/**
 * 동기화 작업(Job) 저장소 (SQLite jobs 테이블, INT-002 T-01).
 *
 * - 사용자 수정(create/update)은 rev +1, updatedAt 갱신, 경로 안전 규칙(S1~S4a) 검사.
 * - 실행 기록·스케줄 같은 관리 필드(lastRun, autoSync.nextRunAt/lastAutoRunAt)는
 *   setBookkeeping으로만 바꾸고 rev/updatedAt을 건드리지 않는다(비교 계획 토큰 보호).
 *   단, 자동 실행을 켜고 끄거나 스케줄(종류·주기·시각·요일)을 바꾸면 nextRunAt을 다시 정한다(nextRunAfterEdit, MVP_SPEC §10.2).
 * - 목록은 메모리 캐시로 동기 조회한다. 쓰기는 행 단위 SQL이고, 커밋에 성공한 뒤에만
 *   캐시를 바꾸고 onChange를 부른다. 읽을 수 없는 행은 건너뛰되 지우지 않는다.
 * - 공용 제외 패턴 연결(excludePatternIds)은 job_exclude_patterns가 원본이다(INT-002 T-03).
 *   jobs.data에는 넣지 않고, 읽을 때 연결 테이블로 채운다(pattern_id 정렬). 작업 행과 연결은 한 트랜잭션.
 * - 그룹(groupId)은 jobs.group_id 열이 원본이다(INT-008 FR-17). jobs.data에는 넣지 않고, 그룹 지정·해제는
 *   setGroup으로만 바꾼다(rev/updatedAt을 올리지 않아 비교 계획 토큰이 무효가 되지 않는다).
 * - 저장 입력은 병합 뒤 zJobDraft(새 한도)로 다시 검사한다. 읽기·관리 필드 기록은 zJob(읽기 한도).
 * - remote 이름 변경은 여러 작업과 북마크를 한 트랜잭션으로 쓰므로 준비·쓰기·캐시 반영·알림을 나눠 두고
 *   remote-rename.ts의 renameRemoteReferences가 묶어 부른다.
 *
 * @author dev-Joy 2026-10-28
 */

// ========== External imports ==========
import { randomUUID } from "node:crypto";
import { z } from "zod";

// ========== Internal imports ==========
import { clsAppError, toErrorPayload } from "@/main/lib/app-error";
import { nowIso } from "@/main/lib/time";
import { clsSqliteError, type clsSqliteDb } from "@/main/store/sqlite-db";
import type { itfAppNotice } from "@/shared/ipc-contract";
import { checkBackupDir, checkPathPair, replaceRemoteName } from "@/shared/path-utils";
import { nextRunAfterEdit } from "@/shared/schedule";
import {
    zJob,
    zJobDraft,
    zJobPatch,
    type typJob,
    type typJobDraft,
    type typJobPatch,
} from "@/shared/schemas/job";

export const MAX_JOB_NAME = 80;
export const COPY_SUFFIX = " (복사)";

export interface itfJobBookkeeping {
    lastRun?: typJob["lastRun"];
    nextRunAt?: string | null;
    lastAutoRunAt?: string | null;
}

export interface itfJobStoreOptions {
    db: clsSqliteDb;
    /** 경로 비교 시 대소문자 무시 여부 (설정값을 매번 읽는다) */
    caseInsensitive: () => boolean;
    onNotice?: (n: itfAppNotice) => void;
    onChange?: (jobs: typJob[]) => void;
}

const zDataRow = z.object({ data: z.string(), group_id: z.string().nullish() });

const SQL_SELECT_ALL = "SELECT data, group_id FROM jobs ORDER BY seq";
const SQL_SELECT_GROUPS = "SELECT id, group_id FROM jobs";
const SQL_GROUP_EXISTS = "SELECT id FROM groups WHERE id = $id";
const SQL_SET_GROUP = "UPDATE jobs SET group_id = $groupId WHERE id = $id";
const SQL_INSERT =
    "INSERT INTO jobs (id, name, rev, created_at, updated_at, data, group_id) VALUES ($id, $name, $rev, $createdAt, $updatedAt, $data, $groupId)";
const SQL_UPDATE =
    "UPDATE jobs SET name = $name, rev = $rev, created_at = $createdAt, updated_at = $updatedAt, data = $data WHERE id = $id";
const SQL_DELETE = "DELETE FROM jobs WHERE id = $id";
const SQL_SELECT_LINKS = "SELECT job_id, pattern_id FROM job_exclude_patterns ORDER BY pattern_id";
const SQL_DELETE_LINKS = "DELETE FROM job_exclude_patterns WHERE job_id = $jobId";
const SQL_INSERT_LINK =
    "INSERT INTO job_exclude_patterns (job_id, pattern_id) VALUES ($jobId, $patternId)";

/** SQLITE_CONSTRAINT_FOREIGNKEY(확장), SQLITE_CONSTRAINT(기본) */
const SQLITE_CONSTRAINT_FOREIGNKEY = 787;
const SQLITE_CONSTRAINT = 19;

const zLinkRow = z.object({ job_id: z.string(), pattern_id: z.string() });
const zGroupRow = z.object({ id: z.string(), group_id: z.string().nullish() });

/** DB 행 값. 전체 작업은 data(JSON)에(연결·그룹 제외), 조회용 열은 따로 둔다 */
function f_Row(job: typJob): Record<string, string | number> {
    const { excludePatternIds: _links, groupId: _groupId, ...data } = job;
    return {
        id: job.id,
        name: job.name,
        rev: job.rev,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        data: JSON.stringify(data),
    };
}

/** 연결 id 정규화: 중복 제거·정렬(읽을 때 순서와 같게) */
function f_NormalizeIds(ids: readonly string[]): string[] {
    return [...new Set(ids)].toSorted();
}

/** 저장 입력 재검사용 초안(편집 가능한 필드만) */
function f_DraftOf(job: typJob): typJobDraft {
    return {
        name: job.name,
        notes: job.notes,
        source: job.source,
        destination: job.destination,
        mode: job.mode,
        scope: job.scope,
        excludes: job.excludes,
        excludePatternIds: job.excludePatternIds,
        options: job.options,
        configPathOverride: job.configPathOverride,
        backupDir: job.backupDir,
        autoSync: {
            enabled: job.autoSync.enabled,
            intervalMinutes: job.autoSync.intervalMinutes,
            allowDeletes: job.autoSync.allowDeletes,
            kind: job.autoSync.kind,
            timeOfDay: job.autoSync.timeOfDay,
            weekdays: job.autoSync.weekdays,
            backend: job.autoSync.backend,
        },
    };
}

/** 없는 공용 패턴을 연결하려던 FK 오류면 VALIDATION으로 바꾼다 */
function f_MapLinkError(e: unknown): unknown {
    const fk =
        e instanceof clsSqliteError &&
        (e.sqliteCode === SQLITE_CONSTRAINT_FOREIGNKEY ||
            (e.sqliteCode === SQLITE_CONSTRAINT && /FOREIGN KEY/i.test(e.detail ?? "")));
    if (fk) {
        return new clsAppError(
            "VALIDATION",
            "없는 제외 패턴을 고른 작업은 저장할 수 없습니다. 목록을 새로 고친 뒤 다시 저장하세요.",
            e.detail,
        );
    }
    return e;
}

/** 저장 검사 오류에 작업 이름을 붙인다(ZodError는 VALIDATION으로) */
function f_WithJobName(e: unknown, name: string): unknown {
    if (!(e instanceof clsAppError || e instanceof z.ZodError)) return e;
    const p = toErrorPayload(e);
    return new clsAppError(
        p.code,
        `작업 ‘${name}’의 경로를 새 이름으로 바꿀 수 없습니다. ${p.message}`,
        p.detail,
    );
}

/** data 열 → 작업. 그룹은 group_id 열 값이 원본이다. JSON·스키마가 맞지 않으면 null */
function f_ParseRow(row: unknown): typJob | null {
    const r = zDataRow.safeParse(row);
    if (!r.success) return null;
    try {
        const parsed = zJob.safeParse(JSON.parse(r.data.data));
        return parsed.success ? { ...parsed.data, groupId: r.data.group_id ?? null } : null;
    } catch {
        return null;
    }
}

export class clsJobStore {
    private readonly db: clsSqliteDb;
    private readonly opts: itfJobStoreOptions;
    private jobs: typJob[] = [];

    constructor(opts: itfJobStoreOptions) {
        this.opts = opts;
        this.db = opts.db;
    }

    async load(): Promise<typJob[]> {
        const rows = this.db.all(SQL_SELECT_ALL);
        const jobs: typJob[] = [];
        let skipped = 0;
        for (const row of rows) {
            const job = f_ParseRow(row);
            if (job) jobs.push(job);
            else skipped += 1;
        }
        const links = this.readLinks();
        for (const job of jobs) job.excludePatternIds = links.get(job.id) ?? [];
        if (skipped > 0) {
            this.opts.onNotice?.({
                level: "error",
                message: `작업 목록에서 읽을 수 없는 작업 ${skipped}개를 건너뛰었습니다. 저장된 값은 지우지 않았습니다.`,
            });
        }
        this.jobs = jobs;
        return this.jobs;
    }

    list(): typJob[] {
        return this.jobs;
    }

    /** 연결 테이블을 다시 읽어 캐시를 맞추고 onChange를 부른다(rev는 그대로). 공용 패턴을 지운 뒤 부른다 */
    refreshExcludeLinks(): void {
        const links = this.readLinks();
        this.jobs = this.jobs.map((j) => ({ ...j, excludePatternIds: links.get(j.id) ?? [] }));
        this.opts.onChange?.(this.jobs);
    }

    /**
     * 작업의 그룹을 바꾼다(그룹 없음은 null). rev/updatedAt은 바꾸지 않는다 — 비교 계획 토큰(jobRev)이
     * 무효가 되지 않게 하기 위함이다(Q-3). 없는 그룹이면 VALIDATION.
     */
    async setGroup(id: string, groupId: string | null): Promise<typJob> {
        const job = this.get(id);
        if (groupId !== null && !this.db.get(SQL_GROUP_EXISTS, { id: groupId })) {
            throw new clsAppError(
                "VALIDATION",
                "없는 그룹입니다. 그룹 목록을 새로 고친 뒤 다시 시도하세요.",
            );
        }
        const { changes } = this.db.run(SQL_SET_GROUP, { id, groupId });
        if (changes === 0) throw new clsAppError("NOT_FOUND", "작업을 찾을 수 없습니다.");
        const next: typJob = { ...job, groupId };
        this.jobs = this.jobs.map((j) => (j.id === id ? next : j));
        this.opts.onChange?.(this.jobs);
        return next;
    }

    /** group_id 열을 다시 읽어 캐시를 맞춘다(rev 그대로). 그룹을 지워 작업이 그룹 없음이 된 뒤 부른다 */
    refreshGroups(): void {
        const groups = new Map<string, string | null>();
        for (const row of this.db.all(SQL_SELECT_GROUPS)) {
            const r = zGroupRow.safeParse(row);
            if (r.success) groups.set(r.data.id, r.data.group_id ?? null);
        }
        this.jobs = this.jobs.map((j) => ({ ...j, groupId: groups.get(j.id) ?? null }));
        this.opts.onChange?.(this.jobs);
    }

    get(id: string): typJob {
        const job = this.list().find((j) => j.id === id);
        if (!job) throw new clsAppError("NOT_FOUND", "작업을 찾을 수 없습니다.");
        return job;
    }

    async create(draftInput: typJobDraft): Promise<typJob> {
        const draft = zJobDraft.parse(draftInput);
        this.assertPaths(draft);
        const now = nowIso();
        const job: typJob = {
            ...draft,
            excludePatternIds: f_NormalizeIds(draft.excludePatternIds),
            id: randomUUID(),
            groupId: null,
            autoSync: {
                ...draft.autoSync,
                nextRunAt: nextRunAfterEdit(null, draft.autoSync, new Date(now)),
                lastAutoRunAt: null,
            },
            rev: 0,
            createdAt: now,
            updatedAt: now,
            lastRun: null,
        };
        return this.insert(job);
    }

    async update(id: string, patchInput: typJobPatch): Promise<typJob> {
        const patch = zJobPatch.parse(patchInput);
        const job = this.get(id);
        const now = nowIso();
        // 관리 필드(nextRunAt/lastAutoRunAt)는 화면 입력으로 바꾸지 않는다.
        // 켜고 끄거나 주기를 바꾼 경우에만 nextRunAt을 다시 정한다
        const autoSync = patch.autoSync ? { ...job.autoSync, ...patch.autoSync } : job.autoSync;
        const next: typJob = {
            ...job,
            ...patch,
            excludePatternIds: f_NormalizeIds(patch.excludePatternIds ?? job.excludePatternIds),
            options: patch.options ?? job.options,
            autoSync: {
                ...autoSync,
                nextRunAt: nextRunAfterEdit(job.autoSync, autoSync, new Date(now)),
            },
            rev: job.rev + 1,
            updatedAt: now,
        };
        // 저장할 때만 새 한도로 막는다(예전 값이 한도를 넘어도 읽기·관리 기록은 계속된다)
        zJobDraft.parse(f_DraftOf(next));
        this.assertPaths(next);
        return this.replace(next, true);
    }

    async remove(id: string): Promise<void> {
        this.get(id);
        this.db.run(SQL_DELETE, { id });
        this.jobs = this.jobs.filter((j) => j.id !== id);
        this.opts.onChange?.(this.jobs);
    }

    async duplicate(id: string): Promise<typJob> {
        const src = this.get(id);
        const now = nowIso();
        const base = src.name.slice(0, MAX_JOB_NAME - COPY_SUFFIX.length);
        const copy: typJob = {
            ...structuredClone(src),
            id: randomUUID(),
            name: `${base}${COPY_SUFFIX}`,
            autoSync: {
                ...src.autoSync,
                nextRunAt: nextRunAfterEdit(null, src.autoSync, new Date(now)),
                lastAutoRunAt: null,
            },
            rev: 0,
            createdAt: now,
            updatedAt: now,
            lastRun: null,
        };
        return this.insert(copy);
    }

    /** 실행 결과·스케줄 기록. rev/updatedAt은 바꾸지 않는다 */
    async setBookkeeping(id: string, b: itfJobBookkeeping): Promise<typJob> {
        const job = this.get(id);
        return this.replace({
            ...job,
            lastRun: b.lastRun === undefined ? job.lastRun : b.lastRun,
            autoSync: {
                ...job.autoSync,
                nextRunAt: b.nextRunAt === undefined ? job.autoSync.nextRunAt : b.nextRunAt,
                lastAutoRunAt:
                    b.lastAutoRunAt === undefined ? job.autoSync.lastAutoRunAt : b.lastAutoRunAt,
            },
        });
    }

    /**
     * remote 이름 변경 준비(쓰기 없음): 기본 conf를 쓰고 원본·대상·백업 폴더가 from을 정확히 가리키는 작업의 새 값.
     * rev +1·updatedAt만 함께 바꾸고 예약 필드(nextRunAt 등)는 그대로 둔다.
     * 저장 검사를 통과하지 못하면 작업 이름이 든 오류를 던진다.
     */
    prepareRemoteRename(from: string, to: string): typJob[] {
        const now = nowIso();
        const out: typJob[] = [];
        for (const job of this.jobs) {
            if (job.configPathOverride !== null) continue;
            const source = replaceRemoteName(job.source, from, to);
            const destination = replaceRemoteName(job.destination, from, to);
            const backupDir =
                job.backupDir === null ? null : replaceRemoteName(job.backupDir, from, to);
            if (source === null && destination === null && backupDir === null) continue;
            const next: typJob = {
                ...job,
                source: source ?? job.source,
                destination: destination ?? job.destination,
                backupDir: backupDir ?? job.backupDir,
                rev: job.rev + 1,
                updatedAt: now,
            };
            try {
                zJobDraft.parse(f_DraftOf(next));
                this.assertPaths(next);
                out.push(zJob.parse(next));
            } catch (e) {
                throw f_WithJobName(e, job.name);
            }
        }
        return out;
    }

    /** 바깥 트랜잭션 안에서 부른다: 준비한 작업 행을 쓴다(제외 패턴 연결·그룹은 건드리지 않음) */
    writeRemoteRename(jobs: readonly typJob[]): void {
        for (const job of jobs) {
            const { changes } = this.db.run(SQL_UPDATE, f_Row(job));
            if (changes === 0) throw new clsAppError("NOT_FOUND", "작업을 찾을 수 없습니다.");
        }
    }

    /** 커밋 뒤 부른다: 캐시만 바꾼다(알림은 notifyChange) */
    adoptRemoteRename(jobs: readonly typJob[]): void {
        const byId = new Map(jobs.map((j) => [j.id, j]));
        this.jobs = this.jobs.map((j) => byId.get(j.id) ?? j);
    }

    /** 지금 목록으로 onChange를 부른다 */
    notifyChange(): void {
        this.opts.onChange?.(this.jobs);
    }

    /** 원본·대상(S1~S4a)과, sync면 백업 폴더(INT-003 FR-24)를 검사한다. copy의 백업 폴더 값은 무시한다 */
    private assertPaths(
        next: Pick<typJobDraft, "source" | "destination" | "mode" | "backupDir">,
    ): void {
        const caseInsensitive = this.opts.caseInsensitive();
        const { errors } = checkPathPair(next.source, next.destination, caseInsensitive);
        const first = errors[0];
        if (first) {
            throw new clsAppError(
                first.code,
                first.message,
                errors.map((e) => e.message).join("\n"),
            );
        }
        if (next.mode === "sync" && next.backupDir !== null) {
            const issue = checkBackupDir(
                next.backupDir,
                next.source,
                next.destination,
                caseInsensitive,
            );
            if (issue) throw new clsAppError(issue.code, issue.message);
        }
    }

    /** 연결 테이블 → 작업 id별 패턴 id(정렬) */
    private readLinks(): Map<string, string[]> {
        const links = new Map<string, string[]>();
        for (const row of this.db.all(SQL_SELECT_LINKS)) {
            const r = zLinkRow.safeParse(row);
            if (!r.success) continue;
            const list = links.get(r.data.job_id) ?? [];
            list.push(r.data.pattern_id);
            links.set(r.data.job_id, list);
        }
        return links;
    }

    /** 트랜잭션 안에서 부른다: 작업의 연결을 job.excludePatternIds로 바꾼다 */
    private writeLinks(job: typJob): void {
        this.db.run(SQL_DELETE_LINKS, { jobId: job.id });
        for (const patternId of job.excludePatternIds) {
            this.db.run(SQL_INSERT_LINK, { jobId: job.id, patternId });
        }
    }

    /** 검증 → INSERT + 연결(한 트랜잭션) → 캐시 → onChange (DB 실패 시 캐시는 그대로) */
    private insert(jobInput: typJob): typJob {
        const job = zJob.parse(jobInput);
        try {
            this.db.transaction(() => {
                this.db.run(SQL_INSERT, { ...f_Row(job), groupId: job.groupId });
                this.writeLinks(job);
            });
        } catch (e) {
            throw f_MapLinkError(e);
        }
        this.jobs = [...this.jobs, job];
        this.opts.onChange?.(this.jobs);
        return job;
    }

    /**
     * 검증 → UPDATE(id) (+ links면 연결도 같은 트랜잭션) → 캐시 → onChange (DB 실패 시 캐시는 그대로).
     * 관리 필드 기록(links=false)은 연결을 건드리지 않는다
     */
    private replace(jobInput: typJob, links = false): typJob {
        const job = zJob.parse(jobInput);
        try {
            this.db.transaction(() => {
                const { changes } = this.db.run(SQL_UPDATE, f_Row(job));
                if (changes === 0) throw new clsAppError("NOT_FOUND", "작업을 찾을 수 없습니다.");
                if (links) this.writeLinks(job);
            });
        } catch (e) {
            throw f_MapLinkError(e);
        }
        this.jobs = this.jobs.map((j) => (j.id === job.id ? job : j));
        this.opts.onChange?.(this.jobs);
        return job;
    }
}
