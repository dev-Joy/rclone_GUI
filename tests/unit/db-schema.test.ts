// ========== External imports ==========
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// ========== Internal imports ==========
import {
    migrateSchema,
    MIGRATIONS,
    SCHEMA_VERSION,
    type itfMigration,
} from "@/main/store/db-schema";
import { clsSqliteDb, clsSqliteError } from "@/main/store/sqlite-db";

let dir = "";
let db: clsSqliteDb | null = null;

function f_Open(): clsSqliteDb {
    db = clsSqliteDb.open({ file: join(dir, "s.sqlite") });
    return db;
}

function f_Tables(d: clsSqliteDb): string[] {
    return d
        .all("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .map((r) => String(r.name));
}

/** 작업 2·패턴 2·연결 3행을 넣는다(v2 이상). 연결이 있어야 v4 이관의 외래 키 문제가 드러난다 */
function f_InsertLinked(d: clsSqliteDb): void {
    d.exec(`INSERT INTO jobs (id, name, rev, created_at, updated_at, data) VALUES
        ('j1', '작업 1', 0, 'x', 'x', '{}'), ('j2', '작업 2', 0, 'x', 'x', '{}')`);
    d.exec(`INSERT INTO exclude_patterns (id, pattern, created_at, updated_at) VALUES
        ('p1', 'node_modules/**', 'c1', 'u1'), ('p2', '*.tmp', 'c2', 'u2')`);
    d.exec(`INSERT INTO job_exclude_patterns (job_id, pattern_id) VALUES
        ('j1', 'p1'), ('j1', 'p2'), ('j2', 'p1')`);
}

function f_SeedLinkedV3(d: clsSqliteDb): void {
    migrateSchema(d, () => undefined, MIGRATIONS.slice(0, 3));
    f_InsertLinked(d);
}

const LINKED_PATTERNS = [
    { id: "p1", pattern: "node_modules/**", created_at: "c1", updated_at: "u1" },
    { id: "p2", pattern: "*.tmp", created_at: "c2", updated_at: "u2" },
];
const LINKED_LINKS = [
    { job_id: "j1", pattern_id: "p1" },
    { job_id: "j1", pattern_id: "p2" },
    { job_id: "j2", pattern_id: "p1" },
];

function f_Patterns(d: clsSqliteDb): unknown[] {
    return d.all("SELECT id, pattern, created_at, updated_at FROM exclude_patterns ORDER BY id");
}

function f_Links(d: clsSqliteDb): unknown[] {
    return d.all("SELECT job_id, pattern_id FROM job_exclude_patterns ORDER BY job_id, pattern_id");
}

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "rclonegui-schema-"));
});

afterEach(() => {
    db?.close();
    db = null;
    rmSync(dir, { recursive: true, force: true });
});

describe("migrateSchema", () => {
    it("새 DB는 백업 없이 최신(v4) 테이블을 만든다", () => {
        const d = f_Open();
        const backups: number[] = [];
        expect(migrateSchema(d, (v) => backups.push(v))).toEqual({ from: 0, to: SCHEMA_VERSION });
        expect(backups).toEqual([]);
        expect(SCHEMA_VERSION).toBe(4);
        expect(f_Tables(d)).toEqual([
            "exclude_patterns",
            "groups",
            "job_exclude_patterns",
            "jobs",
            "meta",
            "remotes",
            "run_records",
            "schedules",
            "settings",
        ]);
        // 이미 최신이면 아무것도 안 한다
        expect(migrateSchema(d, (v) => backups.push(v))).toEqual({ from: 4, to: 4 });
        expect(backups).toEqual([]);
    });

    it("v2 → 최신: 백업을 먼저 부르고, 기존 작업·이력은 그대로 두며 group_id는 NULL", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined, MIGRATIONS.slice(0, 2));
        expect(d.getUserVersion()).toBe(2);
        d.run(
            "INSERT INTO jobs (id, name, rev, created_at, updated_at, data) VALUES ('j1', '이전 작업', 0, 'x', 'x', '{}')",
        );
        d.run(
            "INSERT INTO run_records (id, job_id, status, started_at, data) VALUES ('r1', 'j1', 'success', 'x', '{}')",
        );
        const backups: number[] = [];
        expect(migrateSchema(d, (v) => backups.push(v))).toEqual({ from: 2, to: SCHEMA_VERSION });
        expect(backups).toEqual([2]);
        expect(f_Tables(d)).toContain("groups");
        expect(d.all("SELECT id, name, group_id FROM jobs")).toEqual([
            { id: "j1", name: "이전 작업", group_id: null },
        ]);
        expect(d.all("SELECT id FROM run_records").map((r) => r.id)).toEqual(["r1"]);
    });

    it("v3 그룹: 이름 CHECK·대소문자 무시 중복 거부, 없는 그룹을 가리키는 작업은 거부", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined);
        const ins = (id: string, name: string, position: number) =>
            d.run(
                "INSERT INTO groups (id, name, position, created_at, updated_at) VALUES ($id, $name, $position, 'x', 'x')",
                { id, name, position },
            );
        ins("g-1", "백업", 0);
        expect(() => ins("g-2", "백업", 1)).toThrow(clsSqliteError);
        expect(() => ins("g-2", " 백업", 1)).toThrow(clsSqliteError);
        expect(() => ins("g-2", "", 1)).toThrow(clsSqliteError);
        ins("g-2", "테스트", 1);
        expect(() =>
            d.run(
                "INSERT INTO jobs (id, name, rev, created_at, updated_at, data, group_id) VALUES ('j', 'n', 0, 'x', 'x', '{}', '없음')",
            ),
        ).toThrow(clsSqliteError);
        d.run(
            "INSERT INTO jobs (id, name, rev, created_at, updated_at, data, group_id) VALUES ('j', 'n', 0, 'x', 'x', '{}', 'g-2')",
        );
        // FK(ON DELETE SET NULL)로 그룹을 지우면 작업의 group_id는 NULL이 된다
        d.run("DELETE FROM groups WHERE id = 'g-2'");
        expect(d.all("SELECT group_id FROM jobs")).toEqual([{ group_id: null }]);
    });

    it("v1 → v2: 백업을 먼저 부르고, #·;·공백 패턴은 버리고 나머지는 옮긴다", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined, MIGRATIONS.slice(0, 1));
        expect(d.getUserVersion()).toBe(1);
        for (const [id, p] of [
            ["k1", "node_modules/**"],
            ["k2", "#주석"],
            ["k3", ";a"],
            ["k4", " a"],
            ["k5", "*.tmp"],
        ] as const) {
            d.run(
                "INSERT INTO exclude_patterns (id, pattern, created_at, updated_at) VALUES ($id, $p, 'x', 'x')",
                { id, p },
            );
        }
        const backups: number[] = [];
        expect(migrateSchema(d, (v) => backups.push(v))).toEqual({ from: 1, to: SCHEMA_VERSION });
        expect(backups).toEqual([1]);
        expect(d.all("SELECT id FROM exclude_patterns ORDER BY id").map((r) => r.id)).toEqual([
            "k1",
            "k5",
        ]);
    });

    it("공용 패턴 제약: 패턴 CHECK, 쓰는 패턴은 못 지움(RESTRICT), 작업을 지우면 연결도 지움(CASCADE)", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined);
        const ins = (id: string, p: string) =>
            d.run(
                "INSERT INTO exclude_patterns (id, pattern, created_at, updated_at) VALUES ($id, $p, 'x', 'x')",
                { id, p },
            );
        for (const bad of [" a", "a ", "a\rb", ""]) {
            expect(() => ins("b", bad)).toThrow(clsSqliteError);
        }
        ins("p1", "a");
        d.run(
            "INSERT INTO jobs (id, name, rev, created_at, updated_at, data) VALUES ('j', 'n', 0, 'x', 'x', '{}')",
        );
        d.run("INSERT INTO job_exclude_patterns (job_id, pattern_id) VALUES ('j', 'p1')");
        expect(() =>
            d.run("INSERT INTO job_exclude_patterns (job_id, pattern_id) VALUES ('j', '없음')"),
        ).toThrow(clsSqliteError);
        expect(() => d.run("DELETE FROM exclude_patterns WHERE id = 'p1'")).toThrow(clsSqliteError);
        d.run("DELETE FROM jobs WHERE id = 'j'");
        expect(d.all("SELECT * FROM job_exclude_patterns")).toEqual([]);
        d.run("DELETE FROM exclude_patterns WHERE id = 'p1'");
    });

    it("v3 → v4: 작업 연결이 있어도 패턴·연결·색인·외래 키를 보존한다", () => {
        const d = f_Open();
        f_SeedLinkedV3(d);
        const backups: number[] = [];
        expect(migrateSchema(d, (v) => backups.push(v))).toEqual({ from: 3, to: 4 });
        expect(backups).toEqual([3]);
        expect(f_Patterns(d)).toEqual(LINKED_PATTERNS);
        expect(f_Links(d)).toEqual(LINKED_LINKS);
        expect(f_Tables(d).filter((n) => n.endsWith("_v4"))).toEqual([]);
        expect(
            d.all(
                "SELECT tbl_name FROM sqlite_master WHERE type = 'index' AND name = 'job_exclude_patterns_pattern'",
            ),
        ).toEqual([{ tbl_name: "job_exclude_patterns" }]);
        expect(
            d
                .all("PRAGMA foreign_key_list(job_exclude_patterns)")
                .map((r) => [r.table, r.from, r.to, r.on_delete])
                .toSorted(),
        ).toEqual([
            ["exclude_patterns", "pattern_id", "id", "RESTRICT"],
            ["jobs", "job_id", "id", "CASCADE"],
        ]);
        expect(d.all("PRAGMA foreign_key_check")).toEqual([]);
    });

    it("v4 제약: #·; 시작은 허용, 공백·줄바꿈·빈 값은 거부, RESTRICT·CASCADE 유지", () => {
        const d = f_Open();
        f_SeedLinkedV3(d);
        migrateSchema(d, () => undefined);
        const ins = (id: string, p: string) =>
            d.run(
                "INSERT INTO exclude_patterns (id, pattern, created_at, updated_at) VALUES ($id, $p, 'x', 'x')",
                { id, p },
            );
        ins("p3", "#a");
        ins("p4", ";a");
        for (const bad of [" a", "a ", "a\rb", ""]) {
            expect(() => ins("b", bad)).toThrow(clsSqliteError);
        }
        expect(() => d.run("DELETE FROM exclude_patterns WHERE id = 'p1'")).toThrow(clsSqliteError);
        d.run("DELETE FROM jobs WHERE id = 'j1'");
        expect(f_Links(d)).toEqual([{ job_id: "j2", pattern_id: "p1" }]);
    });

    it.each([6, 7, 9])("v4 이관이 문장 %i 앞에서 실패하면 v3 데이터가 그대로다", (at) => {
        const d = f_Open();
        f_SeedLinkedV3(d);
        const statements = [...MIGRATIONS[3]!.statements];
        expect(statements).toHaveLength(9);
        statements.splice(at, 0, "CREATE TABLE jobs (x TEXT)");
        const bad: itfMigration[] = [...MIGRATIONS.slice(0, 3), { version: 4, statements }];
        expect(() => migrateSchema(d, () => undefined, bad)).toThrow(clsSqliteError);
        expect(d.getUserVersion()).toBe(3);
        expect(f_Patterns(d)).toEqual(LINKED_PATTERNS);
        expect(f_Links(d)).toEqual(LINKED_LINKS);
        expect(f_Tables(d).filter((n) => n.endsWith("_v4"))).toEqual([]);
    });

    it("v2(작업 연결 있음) → v4: 한 번에 올리고 패턴·연결을 보존한다", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined, MIGRATIONS.slice(0, 2));
        f_InsertLinked(d);
        const backups: number[] = [];
        expect(migrateSchema(d, (v) => backups.push(v))).toEqual({ from: 2, to: 4 });
        expect(backups).toEqual([2]);
        expect(f_Patterns(d)).toEqual(LINKED_PATTERNS);
        expect(f_Links(d)).toEqual(LINKED_LINKS);
        expect(d.all("PRAGMA foreign_key_check")).toEqual([]);
    });

    it("v1 제약: settings id=1, json_valid, 제외 패턴 줄바꿈 거부, schedules는 작업 삭제 시 함께 삭제", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined);
        expect(() =>
            d.run("INSERT INTO settings (id, data, updated_at) VALUES (2, '{}', 'x')"),
        ).toThrow(clsSqliteError);
        expect(() =>
            d.run("INSERT INTO settings (id, data, updated_at) VALUES (1, 'not json', 'x')"),
        ).toThrow(clsSqliteError);
        expect(() =>
            d.run(
                "INSERT INTO exclude_patterns (id, pattern, created_at, updated_at) VALUES ('a', $p, 'x', 'x')",
                { p: "a\nb" },
            ),
        ).toThrow(clsSqliteError);
        d.run(
            "INSERT INTO jobs (id, name, rev, created_at, updated_at, data) VALUES ('j', 'n', 0, 'x', 'x', '{}')",
        );
        d.run(
            "INSERT INTO schedules (job_id, kind, enabled, updated_at) VALUES ('j', 'daily', 1, 'x')",
        );
        expect(() =>
            d.run(
                "INSERT INTO schedules (job_id, kind, enabled, updated_at) VALUES ('없음', 'daily', 1, 'x')",
            ),
        ).toThrow(clsSqliteError);
        d.run("DELETE FROM jobs WHERE id = 'j'");
        expect(d.all("SELECT job_id FROM schedules")).toEqual([]);
    });

    it("기존 데이터가 있는 DB를 올릴 때는 백업을 먼저 부른다", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined);
        const order: string[] = [];
        const v2: itfMigration[] = [
            ...MIGRATIONS,
            { version: SCHEMA_VERSION + 1, statements: ["CREATE TABLE extra (x TEXT) STRICT"] },
        ];
        const r = migrateSchema(
            d,
            (from) => {
                order.push(`backup:${from}`);
                expect(f_Tables(d)).not.toContain("extra");
            },
            v2,
        );
        expect(r).toEqual({ from: SCHEMA_VERSION, to: SCHEMA_VERSION + 1 });
        expect(order).toEqual([`backup:${SCHEMA_VERSION}`]);
        expect(f_Tables(d)).toContain("extra");
    });

    it("다음 버전 실패 시 ROLLBACK하고 user_version을 그대로 둔다", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined);
        const bad: itfMigration[] = [
            ...MIGRATIONS,
            {
                version: SCHEMA_VERSION + 1,
                statements: ["CREATE TABLE half (x TEXT) STRICT", "CREATE TABLE jobs (x TEXT)"],
            },
        ];
        expect(() => migrateSchema(d, () => undefined, bad)).toThrow(clsSqliteError);
        expect(d.getUserVersion()).toBe(SCHEMA_VERSION);
        expect(f_Tables(d)).not.toContain("half");
    });

    it("더 새 버전 DB는 거부하고 파일을 바꾸지 않는다", () => {
        const d = f_Open();
        migrateSchema(d, () => undefined);
        d.setUserVersion(9);
        d.close();
        db = null;
        const before = readFileSync(join(dir, "s.sqlite"));
        const again = f_Open();
        expect(() => migrateSchema(again, () => undefined)).toThrow(/더 새 버전/);
        expect(again.getUserVersion()).toBe(9);
        again.close();
        db = null;
        expect(readFileSync(join(dir, "s.sqlite")).equals(before)).toBe(true);
    });
});
