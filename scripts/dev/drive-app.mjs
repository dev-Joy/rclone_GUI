/**
 * 빌드본(out/) 스모크 확인. 임시 userData로 앱을 두 번 띄워 원격 디버깅(CDP)으로 화면을 조작한다.
 * 0단계: 임시 userData에 v1 저장소(빈 DB, user_version 1)를 만들어 두고, 1회차 시작 때 v4로 올라가는지 본다
 *        (pre-v2 백업·연결 테이블·그룹 표). 공용 제외 패턴 IPC(추가·중복·#시작 허용·삭제)도 1회차에서 확인한다.
 * 1회차: 창 표시, window.rclonegui 확인, 작업 저장, 차단 경로 거부, 설정 변경,
 *        rclone 감지·경로 확인·WSL 목록·외부 링크 거부(설정 파일은 임시 rclone.conf),
 *        작업 화면(새 작업·저장 차단·저장·변경 확인·복제·삭제·remote 선택·접근 확인: 편집은 header의 ‘편집’ 모달)과
 *        설정 모달(상단 막대 ‘설정’),
 *        비교 화면(임시 원본·대상 비교 → 상태 칩·행 표시, 칩 필터·경로 검색),
 *        실행(더 보기 메뉴 미리보기 안내·대상 불변 → 복사 단추 확인 창 → 대상 반영),
 *        실행 중 rclone을 바깥에서 Stop-Process로 강제 종료 → 외부 종료 문구·이력 exitCode -1·로그 exit=-1(0xFFFFFFFF)(INT-005 AC-13),
 *        동기화(삭제 확인 모달·체크 전 비활성 → 비교 뒤 대상 변경 시 사전 확인 불일치 모달·대상 불변
 *        → 다른 작업을 고친 채 다시 비교(변경 버리기 확인 → 막힌 작업의 파일 목록) → 대상 반영),
 *        대상의 가짜 `x.bin.0123abcd.partial`을 비교 목록·삭제 확인 창에서 "취소로 남은 임시 파일"로 표시,
 *        이력 탭(목록·상세·로그 끝부분), 설정(트레이·로그인 시작 표시, 이력 비우기), 자동 실행 일시정지
 * 2회차: 재시작 후 작업·설정·lastRun·일시정지 유지, active-run 없음, 이름순 첫 작업 자동 선택,
 *        자동 실행 재개 → 1분 주기 자동 실행(copy 반영·삭제 허용 끈 sync는 blocked·대상 불변) → 일시정지,
 *        실행 중 창 닫기 → 트레이로 숨김(실행 계속) → 트레이 끄고 창 닫기 → 종료 확인(개발 실행 자동 응답 "종료")
 *        → 취소 뒤 종료·rclone 미잔존·active-run 없음·이력 canceled(전송 시작 기록)
 * 3회차: 중단됨 안내 없음·lastRun canceled·일시정지 유지·자동 실행 예약 유지(중복 실행 없음)·이력 상세 .partial 안내
 * 4회차: --hidden(로그인 시 시작)으로 띄우면 창이 보이지 않음, 콘솔 오류 0건 확인
 * 개발 실행 전용 환경 변수: RCLONEGUI_DEV_TICK_MS(스케줄러 tick 단축), RCLONEGUI_DEV_QUIT_CHOICE(종료 확인 창 자동 응답)
 * 실제 사용자 데이터는 건드리지 않는다(임시 폴더만 사용, 끝나면 삭제).
 *
 * 설치본 모드(--exe <설치된 rcloneGUI.exe>): 그 exe로 띄우고 second-instance도 그 exe로 확인한다.
 *   app:getInfo isPackaged === true, 설정의 로그인 시 시작은 활성. 설치본은 개발 실행 전용 환경 변수를 무시하므로
 *   2회차의 자동 실행·실행 중 종료와 3회차는 건너뛰고, 재시작 유지·창 X 숨김·second-instance·--hidden·콘솔 오류만 본다.
 *   --login-item을 함께 주면 설정에서 로그인 시 시작을 켠다(HKCU Run에 값이 생긴다. 명시할 때만).
 *   --os-schedule을 함께 주면 5회차로 Windows 작업 스케줄러 예약(INT-003 T-01)을 확인한다(설치 스모크가 준다).
 *   RCLONEGUI_OS_SCHEDULER_TEST=1로 임시 userData에서도 OS 예약을 허용한다. 실제 `\rcloneGUI\` 예약이 없을 때만 써야 한다
 *   (앱이 시작 때 DB에 없는 `\rcloneGUI\` 예약을 지우므로 installer-smoke가 사전 확인한다).
 *     - 편집기에서 예약 실행 방식을 Windows 작업 스케줄러로 저장 → `schtasks /Query /XML`로 내용 확인(AC-2)
 *       → 앱 예약으로 바꾸면 OS 예약 삭제(AC-6). 스모크가 등록하는 예약은 모두 매일(지금 − 2분 = 약 24시간 뒤)이라
 *       중간에 멈춰도 스모크 중 발화하지 않는다(발화하면 env 없이 실제 %APPDATA%로 돌기 때문).
 *     - 매일(지금 − 2분 = 약 24시간 뒤) OS 예약으로 바꾼 뒤 앱을 끄고 설치 exe를 `--run-job`으로 직접 실행(AC-3·AC-5:
 *       창 없음·종료 코드 0/2·이력 trigger os-scheduler·차단 기록). `schtasks /Run`은 env 없이 실제 %APPDATA%로 돌므로 쓰지 않는다.
 *     - 앱이 켜진 상태에서 `--run-job` → 두 번째 프로세스 0으로 끝나고 첫 프로세스가 실행(AC-4)
 *     - 매일 OS 예약 하나를 남기고 끝낸다(installer-smoke가 제거 뒤 남지 않는지 본다, AC-7). 중간 실패면 지운다.
 *
 * 실행: pnpm run build 후 node scripts/dev/drive-app.mjs   (Windows node)
 *       개발 서버(HMR·개발 CSP)로 확인: node scripts/dev/drive-app.mjs --dev
 *       설치본으로 확인: node scripts/dev/drive-app.mjs --exe <설치 폴더>\rcloneGUI.exe [--login-item]
 *
 * @author dev-Joy 2026-10-28
 */

// ========== External imports ==========
import { execFile, spawn } from "node:child_process";
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    utimesSync,
    writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const electronExe = createRequire(join(repoRoot, "package.json"))("electron");
const PORT = 9333;
const DEV = process.argv.includes("--dev");
const exeArgAt = process.argv.indexOf("--exe");
/** 설치본 exe 경로(--exe). 없으면 null(개발·빌드본 모드) */
const EXE = exeArgAt > 0 ? resolve(process.argv[exeArgAt + 1] ?? "") : null;
const PACKAGED = EXE !== null;
const LOGIN_ITEM = process.argv.includes("--login-item");
const OS_SCHEDULE = process.argv.includes("--os-schedule");
if (PACKAGED && (DEV || !existsSync(EXE))) {
    console.error("--exe에는 설치된 rcloneGUI.exe 경로를 주고 --dev와 함께 쓰지 않습니다.");
    process.exit(2);
}
if (LOGIN_ITEM && !PACKAGED) {
    console.error("--login-item은 --exe(설치본)와 함께만 씁니다.");
    process.exit(2);
}
if (OS_SCHEDULE && !PACKAGED) {
    console.error("--os-schedule은 --exe(설치본)와 함께만 씁니다.");
    process.exit(2);
}

const SCHTASKS = `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\schtasks.exe`;

/** schtasks(셸 없음). 출력은 바이트 → latin1(파이프 출력은 콘솔 코드페이지라 ASCII 부분만 비교한다) */
function f_Schtasks(args) {
    return new Promise((done) => {
        execFile(
            SCHTASKS,
            args,
            { shell: false, windowsHide: true, encoding: "buffer", timeout: 30_000 },
            (err, stdout) =>
                done({
                    code: err ? (typeof err.code === "number" ? err.code : -1) : 0,
                    text: Buffer.from(stdout ?? []).toString("latin1"),
                }),
        );
    });
}

const POWERSHELL = `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;

/** powershell(셸 없음). 인자에는 숫자 pid만 넣는다(안전 규칙 1의 정신) */
function f_PowerShell(args) {
    return new Promise((done) => {
        execFile(
            POWERSHELL,
            args,
            { shell: false, windowsHide: true, timeout: 30_000 },
            (err, stdout, stderr) =>
                done({
                    code: err ? (typeof err.code === "number" ? err.code : -1) : 0,
                    text: `${stdout ?? ""}${stderr ?? ""}`,
                }),
        );
    });
}

/** 설치 exe를 --run-job으로 직접 실행한다(헤드리스). 도는 동안 창이 보였는지도 본다 */
async function f_RunHeadless(userData, args, timeoutMs = 180_000) {
    const child = spawn(EXE, args, {
        cwd: dirname(EXE),
        env: { ...process.env, RCLONEGUI_USER_DATA: userData, RCLONE_CONFIG: smokeConf },
        stdio: "ignore",
        shell: false,
        windowsHide: false,
    });
    const state = { exitCode: null };
    const exited = new Promise((r) =>
        child.once("exit", (code) => {
            state.exitCode = code;
            r();
        }),
    );
    let shown = false;
    const started = Date.now();
    while (state.exitCode === null && Date.now() - started < timeoutMs) {
        if (await f_WindowShown(child.pid)) shown = true;
        await Promise.race([exited, f_Sleep(300)]);
    }
    if (state.exitCode === null) {
        execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { shell: false }, () => {});
        await exited;
        return { code: "timeout", shown };
    }
    return { code: state.exitCode, shown };
}

function f_Pad2(n) {
    return String(n).padStart(2, "0");
}

/** 앱이 끝난 뒤 저장소 DB(rclonegui-store.sqlite)에서 실행 이력 하나를 읽는다. 없으면 null */
function f_ReadRunRecord(userData, runId) {
    const file = join(userData, "rclonegui-store.sqlite");
    if (!runId || !existsSync(file)) return null;
    const db = new DatabaseSync(file, { readOnly: true });
    try {
        const row = db.prepare("SELECT data FROM run_records WHERE id = ?").get(runId);
        return row ? JSON.parse(String(row.data)) : null;
    } finally {
        db.close();
    }
}

/**
 * v1 저장소를 만든다(db-schema.ts의 V1과 같은 테이블, user_version 1). 시작 때 최신(v4)으로 올라가는지 확인하는 용도
 */
function f_SeedV1Db(userData) {
    const db = new DatabaseSync(join(userData, "rclonegui-store.sqlite"));
    try {
        db.exec(`
            CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
            CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1),
                data TEXT NOT NULL CHECK (json_valid(data)), updated_at TEXT NOT NULL) STRICT;
            CREATE TABLE jobs (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
                rev INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                data TEXT NOT NULL CHECK (json_valid(data))) STRICT;
            CREATE TABLE run_records (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, job_id TEXT NOT NULL,
                status TEXT NOT NULL, started_at TEXT NOT NULL, log_file TEXT,
                data TEXT NOT NULL CHECK (json_valid(data))) STRICT;
            CREATE INDEX run_records_job_seq ON run_records (job_id, seq DESC);
            CREATE INDEX run_records_running ON run_records (status) WHERE status = 'running';
            CREATE TABLE remotes (id TEXT PRIMARY KEY, alias TEXT NOT NULL UNIQUE, remote_name TEXT NOT NULL,
                base_path TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
            CREATE TABLE exclude_patterns (id TEXT PRIMARY KEY, pattern TEXT NOT NULL UNIQUE CHECK (
                length(pattern) BETWEEN 1 AND 512 AND instr(pattern, char(10)) = 0
                AND instr(pattern, char(13)) = 0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
            CREATE TABLE schedules (job_id TEXT PRIMARY KEY REFERENCES jobs (id) ON DELETE CASCADE,
                kind TEXT NOT NULL CHECK (kind IN ('interval', 'daily', 'weekly')), interval_minutes INTEGER,
                time_of_day TEXT, weekdays INTEGER, enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
                next_run_at TEXT, last_run_at TEXT, updated_at TEXT NOT NULL) STRICT;
            PRAGMA user_version = 1;
        `);
    } finally {
        db.close();
    }
}

/** 앱이 끝난 뒤 저장소 스키마 버전과 연결 테이블·그룹 표 유무 */
function f_ReadSchema(userData) {
    const db = new DatabaseSync(join(userData, "rclonegui-store.sqlite"), { readOnly: true });
    try {
        const version = Number(db.prepare("PRAGMA user_version").get()?.user_version ?? 0);
        const link = db
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'job_exclude_patterns'",
            )
            .get();
        const groups = db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'groups'")
            .get();
        return { version, hasLinks: link !== undefined, hasGroups: groups !== undefined };
    } finally {
        db.close();
    }
}

function f_Sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

async function f_WaitTarget() {
    for (let i = 0; i < 240; i += 1) {
        try {
            const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
            const page = list.find(
                (t) =>
                    t.type === "page" &&
                    (DEV ? t.url.startsWith("http://localhost") : t.url.includes("index.html")),
            );
            if (page) return page;
        } catch {
            // 아직 뜨는 중
        }
        await f_Sleep(250);
    }
    throw new Error("앱 페이지를 찾지 못했습니다.");
}

async function f_Connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((r, j) => {
        ws.addEventListener("open", r, { once: true });
        ws.addEventListener("error", j, { once: true });
    });
    let seq = 0;
    const pending = new Map();
    const consoleErrors = [];
    ws.addEventListener("message", (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
        } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
            consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
        } else if (msg.method === "Runtime.exceptionThrown") {
            consoleErrors.push(msg.params.exceptionDetails.text);
        } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
            consoleErrors.push(msg.params.entry.text);
        }
    });
    // 페이지가 사라지면 응답이 오지 않으므로 30초 뒤 실패로 돌려준다(스크립트가 멈추지 않게)
    const send = (method, params = {}) =>
        new Promise((r) => {
            seq += 1;
            const id = seq;
            const timer = setTimeout(() => {
                pending.delete(id);
                r({ result: { exceptionDetails: { text: `CDP 응답 없음: ${method}` } } });
            }, 30_000);
            pending.set(id, (msg) => {
                clearTimeout(timer);
                r(msg);
            });
            ws.send(JSON.stringify({ id, method, params }));
        });
    const evaluate = async (expression) => {
        const r = await send("Runtime.evaluate", {
            expression,
            awaitPromise: true,
            returnByValue: true,
        });
        if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
        return r.result.result.value;
    };
    await send("Runtime.enable");
    await send("Log.enable");
    return { ws, evaluate, consoleErrors };
}

/** extra.env: 더할 환경 변수, extra.args: 앱 인자(예: --hidden) */
async function f_Launch(userData, extra = {}) {
    const appArgs = extra.args ?? [];
    const [cmd, args] = DEV
        ? [
              process.execPath,
              [
                  join(repoRoot, "node_modules", "electron-vite", "bin", "electron-vite.js"),
                  "dev",
                  "--remoteDebuggingPort",
                  String(PORT),
                  ...(appArgs.length > 0 ? ["--", ...appArgs] : []),
              ],
          ]
        : PACKAGED
          ? [EXE, [`--remote-debugging-port=${PORT}`, ...appArgs]]
          : [electronExe, [repoRoot, `--remote-debugging-port=${PORT}`, ...appArgs]];
    const child = spawn(cmd, args, {
        cwd: PACKAGED ? dirname(EXE) : repoRoot,
        env: {
            ...process.env,
            RCLONEGUI_USER_DATA: userData,
            RCLONE_CONFIG: smokeConf,
            ELECTRON_RENDERER_URL: "",
            ...extra.env,
        },
        stdio: "ignore",
        shell: false,
        windowsHide: false,
    });
    const target = await f_WaitTarget();
    const cdp = await f_Connect(target.webSocketDebuggerUrl);
    // React 첫 렌더 대기 (숨긴 창도 렌더링은 한다)
    for (let i = 0; i < 40; i += 1) {
        if (await cdp.evaluate("document.querySelector('h1')?.textContent ?? ''")) break;
        await f_Sleep(250);
    }
    return { child, ...cdp };
}

async function f_Close(app) {
    app.ws.close();
    const exited = new Promise((r) => app.child.once("exit", r));
    // 개발 모드는 node → electron 자식까지 함께 종료해야 한다
    execFile(
        "taskkill",
        ["/PID", String(app.child.pid), "/T", "/F"],
        { shell: false },
        () => undefined,
    );
    await exited;
    await f_Sleep(500);
}

const js = (v) => JSON.stringify(v);

const QUIT_FILES = 3000;
/** main의 종료 대기(10초) + 여유 */
const QUIT_TIMEOUT_MS = 15_000;

/**
 * 창 X와 같은 닫기 요청(WM_CLOSE)을 보낸다: taskkill을 /F 없이 쓴다.
 * 화면의 window.close()는 페이지(webContents)를 바로 닫아 BrowserWindow close 흐름을 타지 않는다.
 */
function f_SendClose(pid) {
    return new Promise((done) => {
        execFile("taskkill", ["/PID", String(pid)], { shell: false, windowsHide: true }, () =>
            done(),
        );
    });
}

/**
 * 프로세스에 보이는 창이 있는지. .NET MainWindowHandle은 보이는 최상위 창만 돌려준다(숨긴 창이면 0).
 * (Chromium visibilityState는 한 번도 보인 적 없는 창을 "visible"로 알려 쓸 수 없다)
 */
function f_WindowShown(pid) {
    return new Promise((done) => {
        execFile(
            "powershell.exe",
            ["-NoProfile", "-Command", `(Get-Process -Id ${Number(pid)}).MainWindowHandle`],
            { shell: false, windowsHide: true },
            (err, out) => done(!err && out.trim() !== "" && out.trim() !== "0"),
        );
    });
}

/** 같은 userData로 앱을 한 번 더 띄운다(단일 인스턴스: 기존 앱이 창을 보이고 새 프로세스는 바로 끝난다) */
function f_SecondInstance(userData) {
    return new Promise((done) => {
        const [cmd, args] = PACKAGED ? [EXE, []] : [electronExe, [repoRoot]];
        const child = spawn(cmd, args, {
            cwd: PACKAGED ? dirname(EXE) : repoRoot,
            env: { ...process.env, RCLONEGUI_USER_DATA: userData, ELECTRON_RENDERER_URL: "" },
            stdio: "ignore",
            shell: false,
        });
        child.once("exit", (code) => done(code));
    });
}

/** tasklist로 PID가 살아 있는지 (Windows) */
function f_PidAlive(pid) {
    return new Promise((done) => {
        execFile(
            "tasklist",
            ["/FI", `PID eq ${pid}`, "/NH", "/FO", "CSV"],
            { shell: false, windowsHide: true },
            (err, out) => done(!err && out.includes(`"${pid}"`)),
        );
    });
}

/** 화면 조작 도우미 (React 제어 입력은 네이티브 setter + input/change 이벤트로 바꾼다) */
function f_Ui(app) {
    return {
        text: () => app.evaluate("document.body.innerText"),
        /** 글자가 정확히 같은 첫 버튼(비활성 포함 여부 선택). 여러 모달이 겹치면 문서 순서 첫 모달 안에서 찾는다 */
        click: (label, { inDialog = false } = {}) =>
            app.evaluate(`(() => {
                const root = ${inDialog} ? document.querySelector("dialog[open]") : document;
                const b = [...(root?.querySelectorAll("button") ?? [])]
                    .find((x) => x.textContent.trim() === ${js(label)} && !x.disabled);
                if (!b) return false;
                b.click();
                return true;
            })()`),
        /** 열린 모달이 여럿일 때(편집 + 확인 창) 어느 모달에 있든 같은 글자 단추를 누른다 */
        clickDialog: (label) =>
            app.evaluate(`(() => {
                const b = [...document.querySelectorAll("dialog[open] button")]
                    .find((x) => x.textContent.trim() === ${js(label)} && !x.disabled);
                if (!b) return false;
                b.click();
                return true;
            })()`),
        /** 선택자로 요소를 누른다(E2E용 id가 있는 단추 등) */
        clickSel: (selector) =>
            app.evaluate(`(() => {
                const el = document.querySelector(${js(selector)});
                if (!el) return false;
                el.click();
                return true;
            })()`),
        disabled: (label) =>
            app.evaluate(`[...document.querySelectorAll("button")]
                .filter((x) => x.textContent.trim() === ${js(label)})
                .map((x) => x.disabled)`),
        /** 사이드바의 작업 항목(이름이 정확히 같은 것) 클릭. 이름은 목록 항목의 span id(job-item-name-*)로 찾는다 */
        clickJob: (name) =>
            app.evaluate(`(() => {
                const b = [...document.querySelectorAll("nav[aria-labelledby=jobs-title] li button")]
                    .find((x) => x.querySelector('span[id^="job-item-name-"]')?.textContent === ${js(name)});
                if (!b) return false;
                b.click();
                return true;
            })()`),
        fill: (selector, value) =>
            app.evaluate(`(() => {
                const el = document.querySelector(${js(selector)});
                if (!el) return false;
                const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
                    : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype
                    : HTMLInputElement.prototype;
                Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${js(value)});
                el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
                return true;
            })()`),
        value: (selector) => app.evaluate(`document.querySelector(${js(selector)})?.value ?? null`),
        dialogText: () => app.evaluate(`document.querySelector("dialog[open]")?.innerText ?? ""`),
        /** 열린 모달이 여럿일 때 모두의 글자를 합친다(편집 + 확인 창) */
        dialogsText: () =>
            app.evaluate(
                `[...document.querySelectorAll("dialog[open]")].map((d) => d.innerText).join("\\n")`,
            ),
        /** 조건식이 참이 될 때까지 기다린다 */
        until: async (expression, timeoutMs = 5000) => {
            for (let t = 0; t < timeoutMs; t += 100) {
                if (await app.evaluate(`Boolean(${expression})`)) return true;
                await f_Sleep(100);
            }
            return false;
        },
        /** Promise를 돌려주는 조건식이 참이 될 때까지 기다린다(간격 intervalMs) */
        untilAsync: async (expression, timeoutMs = 5000, intervalMs = 200) => {
            const started = Date.now();
            while (Date.now() - started < timeoutMs) {
                if (await app.evaluate(`(async () => Boolean(await (${expression})))()`)) {
                    return true;
                }
                await f_Sleep(intervalMs);
            }
            return false;
        },
    };
}

const results = [];
function f_Check(name, cond, detail = "") {
    results.push({ name, ok: Boolean(cond), detail });
}

const userData = mkdtempSync(join(tmpdir(), "rclonegui-smoke-"));
// 사용자 rclone.conf 대신 임시 폴더의 빈 설정 파일을 쓴다
const smokeRoot = mkdtempSync(join(tmpdir(), "rclonegui-smoke-conf-"));
const smokeConf = join(smokeRoot, "rclone.conf");
const smokeSrc = join(smokeRoot, "src");
const smokeDst = join(smokeRoot, "dst");
mkdirSync(smokeSrc);
mkdirSync(smokeDst);
// 비교 시나리오용 파일: 원본만 1, 변경 1(크기 다름), 동일 1, 대상만 1
const SMOKE_MTIME = new Date("2026-01-01T00:00:00Z");
for (const [dir, name, text] of [
    [smokeSrc, "new.txt", "new"],
    [smokeSrc, "changed.txt", "changed-longer"],
    [smokeSrc, "same.txt", "same"],
    [smokeDst, "changed.txt", "changed"],
    [smokeDst, "same.txt", "same"],
    [smokeDst, "extra.txt", "extra"],
]) {
    writeFileSync(join(dir, name), text);
    utimesSync(join(dir, name), SMOKE_MTIME, SMOKE_MTIME);
}
// alias remote 2개: 한 글자 이름(x, Windows에서 드라이브 문자로 해석됨)과 일반 이름. 둘 다 임시 폴더를 가리킨다
writeFileSync(
    smokeConf,
    `[x]\ntype = alias\nremote = ${smokeSrc}\n\n[smoke-alias]\ntype = alias\nremote = ${smokeDst}\n`,
);
f_SeedV1Db(userData);
try {
    const a = await f_Launch(userData);
    f_Check(
        "제목 렌더링",
        (await a.evaluate("document.querySelector('h1').textContent")) === "rcloneGUI",
    );
    f_Check(
        "Node 미노출",
        (await a.evaluate("typeof require + '/' + typeof process")) === "undefined/undefined",
    );
    const keys = await a.evaluate("Object.keys(window.rclonegui).join(',')");
    f_Check(
        "window.rclonegui API",
        keys ===
            "app,settings,jobs,groups,excludes,remotes,remoteConfig,compare,run,history,scheduler,rclone,wsl,dialog,system,events",
        keys,
    );
    const info = await a.evaluate("window.rclonegui.app.getInfo()");
    f_Check(
        "app:getInfo",
        info.ok && info.data.userDataPath === userData,
        JSON.stringify(info.data),
    );
    f_Check(`app:getInfo isPackaged === ${PACKAGED}`, info.ok && info.data.isPackaged === PACKAGED);
    const draft = `({ ...{ name: "스모크", notes: "", source: "C:\\\\tmp\\\\src", destination: "test-remote:dst", mode: "copy", scope: "files",
        excludes: ["node_modules/**"], excludePatternIds: [], configPathOverride: null, backupDir: null,
        autoSync: { enabled: false, intervalMinutes: 60, allowDeletes: false, kind: "interval", timeOfDay: "09:00", weekdays: 62, backend: "app" },
        options: { checkers: 8, transfers: 4, fastList: true, skipLinks: true, ignoreErrors: false,
            checkHashes: false, modtimeToleranceMs: 2000, preflightBeforeDestructive: true } } })`;
    const created = await a.evaluate(`window.rclonegui.jobs.create(${draft})`);
    f_Check(
        "jobs:create",
        created.ok && created.data.rev === 0,
        JSON.stringify(created).slice(0, 200),
    );
    const blocked = await a.evaluate(
        `window.rclonegui.jobs.create({ ...${draft}, source: "C:\\\\a", destination: "C:\\\\a\\\\b" })`,
    );
    f_Check(
        "중첩 경로 거부(SAFETY_BLOCKED)",
        !blocked.ok && blocked.error.code === "SAFETY_BLOCKED",
    );
    const invalid = await a.evaluate(`window.rclonegui.jobs.create({ ...${draft}, rev: 3 })`);
    f_Check("검증 실패는 envelope(VALIDATION)", !invalid.ok && invalid.error.code === "VALIDATION");
    const upd = await a.evaluate(`window.rclonegui.settings.update({ ui: { theme: "dark" } })`);
    f_Check("settings:update", upd.ok && upd.data.ui.theme === "dark");
    await f_Sleep(500);
    f_Check(
        "목록에 표시",
        (await a.evaluate("document.body.innerText")).includes("저장된 작업 1개"),
    );
    // Phase 3: rclone 환경·경로 확인 (설정 파일은 임시 폴더의 빈 rclone.conf, RCLONE_CONFIG로 지정)
    const env = await a.evaluate("window.rclonegui.rclone.detect(true)");
    f_Check(
        "rclone:detect envelope",
        env.ok && typeof env.data.detectedAt === "string",
        env.ok ? (env.data.problem?.code ?? "") : env.error.code,
    );
    f_Check(
        "rclone:detect 설정 파일은 RCLONE_CONFIG(임시)",
        env.ok && (env.data.problem !== null || env.data.configSource === "env"),
        env.ok ? env.data.configSource : "",
    );
    const probeDir = await a.evaluate(
        `window.rclonegui.rclone.testPath(${JSON.stringify(userData)})`,
    );
    f_Check(
        "rclone:testPath 임시 폴더",
        probeDir.ok && probeDir.data.exists && probeDir.data.isDirectory,
        probeDir.ok ? probeDir.data.message : probeDir.error.code,
    );
    const probeBad = await a.evaluate(`window.rclonegui.rclone.testPath("relative\\path")`);
    f_Check(
        "rclone:testPath 상대 경로 거부",
        !probeBad.ok && probeBad.error.code === "PATH_INVALID",
    );
    const ext = await a.evaluate(`window.rclonegui.system.openExternal("https://example.com/")`);
    f_Check("system:openExternal 허용 목록 밖 거부", !ext.ok && ext.error.code === "VALIDATION");
    const wsl = await a.evaluate("window.rclonegui.wsl.listDistros()");
    f_Check(
        "wsl:listDistros envelope",
        wsl.ok ? Array.isArray(wsl.data.distros) : wsl.error.code === "WSL_NOT_AVAILABLE",
    );
    // ===== Phase 4: 작업 화면 =====
    const ui = f_Ui(a);
    f_Check("사이드바에서 작업 선택", await ui.clickJob("스모크"));
    f_Check(
        "작업 화면 제목",
        await ui.until(`document.querySelector("#job-title")?.textContent === "스모크"`),
    );
    // 편집은 작업 header의 ‘편집’ 단추로 여는 모달이다
    await ui.click("편집");
    f_Check(
        "편집기에 저장된 값 표시",
        await ui.until(`document.querySelector("input[name=name]")?.value === "스모크"`),
    );
    const checkButtons = await a.evaluate(
        `[...document.querySelectorAll("button")].filter((b) => b.textContent === "접근 확인").length`,
    );
    f_Check("경로 필드마다 접근 확인 버튼(2개)", checkButtons === 2, String(checkButtons));
    // WSL 도우미: 원본 필드에서 열면 배포판을 불러오고 미리보기 경로를 입력란에 넣는 버튼이 보인다
    await ui.click("WSL 도우미");
    await f_Sleep(1500);
    const helperText = await ui.dialogText();
    f_Check(
        "WSL 도우미 버튼 문구(입력란에 넣기)",
        helperText.includes("WSL 배포판 불러오기") &&
            (!wsl.ok ||
                wsl.data.distros.length === 0 ||
                helperText.includes("이 UNC 경로를 입력란에 넣기")),
        helperText.slice(0, 200),
    );
    await ui.click("닫기", { inDialog: true });

    // 새 작업: 설정 기본값으로 초안 (편집 모달을 닫고 목록의 ‘+ 새 작업’을 누른다)
    await ui.click("취소", { inDialog: true });
    await ui.until(`!document.querySelector("dialog[open]")`);
    await ui.click("+ 새 작업");
    await ui.until(`document.querySelector("input[name=name]")?.value === ""`);
    f_Check(
        "새 작업 초안(이름 빈칸, 제외 규칙 = 설정 기본값)",
        (await ui.value("input[name=name]")) === "" &&
            (await ui.value("textarea[name=excludes]")) ===
                "node_modules/**\n_session/**\n_gsdata_/**\n.codegraph/daemon.sock",
    );
    await ui.fill("input[name=name]", "UI 작업");
    await ui.fill("input[name=source]", "/home/x");
    await ui.fill("input[name=destination]", smokeDst);
    await ui.click("저장");
    await f_Sleep(300);
    const countAfterBad = (await a.evaluate("window.rclonegui.jobs.list()")).data.length;
    f_Check(
        "잘못된 경로는 필드 오류로 저장 차단",
        (await ui.text()).includes("WSL 리눅스 경로는") && countAfterBad === 1,
        String(countAfterBad),
    );
    await ui.fill("input[name=source]", smokeSrc);
    await ui.fill("input[name=destination]", join(smokeSrc, "sub"));
    await ui.click("저장");
    await f_Sleep(300);
    f_Check(
        "중첩 경로 저장 차단(화면)",
        (await ui.text()).includes("대상이 원본 폴더 안에 있습니다.") &&
            (await a.evaluate("window.rclonegui.jobs.list()")).data.length === 1,
    );
    await ui.fill("input[name=destination]", smokeDst);
    await ui.click("저장");
    f_Check(
        "정상 저장 → 목록 2개·선택됨",
        (await ui.until(`document.body.innerText.includes("저장된 작업 2개")`)) &&
            (await a.evaluate(
                `document.querySelector("nav [aria-current=true]")?.textContent.includes("UI 작업")`,
            )),
    );
    // 비교는 toolbar의 #job-compare, 실제 실행은 #job-sync (비교 전에는 먼저 비교하라고 안내)
    f_Check(
        "저장 후: 비교 단추 활성·복사 단추는 비교 전 비활성 + 먼저 [비교] 안내",
        (await a.evaluate(
            `document.querySelector("#job-compare")?.disabled === false && document.querySelector("#job-sync")?.disabled === true`,
        )) && (await ui.text()).includes("먼저 [비교]를 누르세요"),
        await a.evaluate(`document.querySelector("#job-sync")?.textContent ?? ""`),
    );
    // 편집 모달을 다시 열어 경로 접근 확인
    await ui.click("편집");
    await ui.until(`document.querySelector("input[name=name]")?.value === "UI 작업"`);
    await ui.click("접근 확인");
    f_Check(
        "접근 확인(임시 원본 폴더) 성공",
        await ui.until(`document.querySelector("[data-state=ok]")`, 15000),
    );

    // 저장하지 않은 변경
    await ui.fill("input[name=name]", "UI 작업 수정");
    // 복제는 더 보기 메뉴 안에 있다. 메뉴를 연 채로 있는지와 비활성을 함께 본다
    await ui.clickSel('button[aria-label="작업 더 보기"]');
    const duplicateLocked = await ui.until(
        `document.querySelector("#job-duplicate")?.disabled === true`,
    );
    // Esc는 편집 모달까지 닫으므로 바깥 누름으로 메뉴만 닫는다
    await a.evaluate(`document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))`);
    await ui.until(`!document.querySelector("[role=menu]")`);
    f_Check(
        "변경 중: 비교·동기화·복제 비활성 + 안내",
        (await a.evaluate(`document.querySelector("#job-compare")?.disabled === true`)) &&
            (await a.evaluate(`document.querySelector("#job-sync")?.disabled === true`)) &&
            duplicateLocked &&
            (await ui.text()).includes("저장하지 않은 변경이 있습니다"),
    );
    await ui.clickJob("스모크");
    await f_Sleep(200);
    f_Check(
        "다른 작업 클릭 → 변경 버리기 확인",
        (await ui.dialogsText()).includes("변경 버리고 이동"),
    );
    await ui.clickDialog("계속 편집");
    await f_Sleep(200);
    f_Check(
        "계속 편집 → 변경 유지",
        (await ui.value("input[name=name]")) === "UI 작업 수정" &&
            !(await ui.dialogsText()).includes("변경 버리고 이동"),
    );
    await ui.clickJob("스모크");
    await f_Sleep(200);
    await ui.clickDialog("변경 버리고 이동");
    f_Check(
        "변경 버리고 이동 → 다른 작업 열림",
        await ui.until(`document.querySelector("#job-title")?.textContent === "스모크"`),
    );

    // remote 선택(기본 rclone.conf = 임시 설정 파일)과 한 글자 remote
    await ui.click("편집");
    await ui.until(`document.querySelector("input[name=name]")?.value === "스모크"`);
    await ui.until(`document.querySelector("#job-source-remote")`, 10000);
    const remoteOptions = await a.evaluate(
        `[...document.querySelectorAll("#job-source-remote option")].map((o) => o.value + ":" + o.disabled)`,
    );
    f_Check(
        "리모트 목록: smoke-alias 선택 가능, x 비활성",
        remoteOptions.includes("smoke-alias:false") && remoteOptions.includes("x:true"),
        remoteOptions.join(","),
    );
    f_Check("한 글자 리모트 경고(편집기)", (await ui.text()).includes("드라이브 문자로 해석"));
    await ui.fill("#job-source-remote", "smoke-alias");
    await f_Sleep(200);
    const sourceAfterPick = await ui.value("input[name=source]");
    const badgeText = await a.evaluate(
        `document.querySelector("input[name=source]")?.closest(".zbcField")?.querySelector(".zbcBadge")?.textContent ?? ""`,
    );
    f_Check(
        "리모트 선택 → 입력값·배지",
        sourceAfterPick === "smoke-alias:" && badgeText === "remote",
        `${sourceAfterPick} / ${badgeText}`,
    );
    await ui.click("저장");
    await f_Sleep(300);
    const smokeJob = (await a.evaluate("window.rclonegui.jobs.list()")).data.find(
        (j) => j.name === "스모크",
    );
    f_Check(
        "리모트 루트 저장 차단",
        (await ui.text()).includes("루트 전체는 지정할 수 없습니다") && smokeJob?.rev === 0,
    );
    await ui.click("취소", { inDialog: true });
    await ui.clickDialog("변경 버리고 이동");
    await f_Sleep(200);

    // 복제·삭제: 복제는 값을 채운 편집 모달을 열고, 저장해야 새 작업이 된다
    const COPY_NAME = "스모크 (복제)";
    await ui.clickSel('button[aria-label="작업 더 보기"]');
    await ui.until(`document.querySelector("#job-duplicate")`);
    await ui.clickSel("#job-duplicate");
    const copyDraftShown = await ui.until(
        `document.querySelector("dialog[open] input[name=name]")?.value === ${js(COPY_NAME)}`,
    );
    const copySource = await ui.value("input[name=source]");
    const copyDest = await ui.value("input[name=destination]");
    const countBeforeCopySave = (await a.evaluate("window.rclonegui.jobs.list()")).data.length;
    f_Check(
        "복제 → 원본 값을 채운 편집 모달(저장 전에는 작업이 늘지 않음)",
        copyDraftShown &&
            copySource === smokeJob?.source &&
            copyDest === smokeJob?.destination &&
            countBeforeCopySave === 2,
        `${copyDraftShown} / ${copySource} / ${copyDest} / ${countBeforeCopySave}`,
    );
    await ui.click("저장", { inDialog: true });
    const copySelected =
        (await ui.until(`document.body.innerText.includes("저장된 작업 3개")`)) &&
        (await ui.until(`!document.querySelector("dialog[open]")`)) &&
        (await ui.until(`document.querySelector("#job-title")?.textContent === ${js(COPY_NAME)}`));
    f_Check("복제 저장 → 사본 선택", copySelected, await ui.dialogsText());
    await ui.clickSel('button[aria-label="작업 더 보기"]');
    await ui.until(`document.querySelector("#job-delete")`);
    await ui.clickSel("#job-delete");
    await f_Sleep(200);
    const deleteDialog = await ui.dialogText();
    // 원본이 지워지면 뒤 단계가 줄줄이 실패하므로, 확인 창이 사본을 가리킬 때만 지운다
    const deletesCopy = copySelected && deleteDialog.includes(COPY_NAME);
    f_Check("삭제 확인 창의 대상이 사본", deletesCopy, deleteDialog);
    await ui.click(deletesCopy ? "작업 삭제" : "취소", { inDialog: true });
    f_Check(
        "삭제 확인 → 사본만 지워짐·다음 작업 선택",
        deleteDialog.includes("파일은 건드리지 않습니다") &&
            (await ui.until(`document.body.innerText.includes("저장된 작업 2개")`)) &&
            (await ui.until(`document.querySelector("#job-title")?.textContent === "UI 작업"`)) &&
            (await a.evaluate("window.rclonegui.jobs.list()")).data.some(
                (j) => j.id === smokeJob?.id,
            ),
        deleteDialog,
    );
    const remotesApi = await a.evaluate(
        `window.rclonegui.rclone.listRemotes(${JSON.stringify(smokeConf)})`,
    );
    f_Check(
        "rclone:listRemotes(지정 설정 파일)",
        remotesApi.ok && remotesApi.data.includes("smoke-alias") && remotesApi.data.includes("x"),
        JSON.stringify(remotesApi),
    );

    // ===== Phase 4: 설정 화면 =====
    await ui.click("설정");
    await ui.until(`document.querySelector("select[name=theme]")`);
    const settingsText = await ui.text();
    f_Check(
        "설정 화면: rclone 설정 + 한 글자 리모트 경고",
        settingsText.includes("rclone 설정") && settingsText.includes("드라이브 문자로 해석"),
    );
    await ui.fill("select[name=theme]", "light");
    await ui.fill("input[name=defaults-checkers]", "12");
    await ui.click("설정 저장");
    await ui.until(`document.documentElement.dataset.theme === "light"`);
    const savedSettings = await a.evaluate("window.rclonegui.settings.get()");
    f_Check(
        "설정 저장(테마 라이트·기본 checkers 12)",
        (await a.evaluate("document.documentElement.dataset.theme")) === "light" &&
            savedSettings.data.defaults.checkers === 12,
    );
    // 저장하면 설정 모달이 닫힌다 → 범위 밖 값을 시험하려고 다시 연다
    await ui.until(`!document.querySelector("dialog[open]")`);
    await ui.click("설정");
    await ui.until(`document.querySelector("input[name=settings-logs-historyLimit]")`);
    await ui.fill("input[name=settings-logs-historyLimit]", "50");
    await ui.click("설정 저장");
    await f_Sleep(300);
    f_Check(
        "설정 범위 밖 값은 저장 차단",
        (await ui.text()).includes("100~5000 사이의 정수를 입력하세요.") &&
            (await a.evaluate("window.rclonegui.settings.get()")).data.logs.historyLimit === 500,
    );
    // 설정 모달의 닫기 아이콘으로 닫으면 저장하지 않은 변경을 먼저 확인한다
    await ui.clickSel('dialog[open] button[aria-label="닫기"]');
    await f_Sleep(200);
    const leaveText = await ui.dialogsText();
    await ui.clickDialog("계속 편집");
    await f_Sleep(200);
    f_Check(
        "설정 미저장 변경 → 닫기 전 확인, 계속 편집 시 유지",
        leaveText.includes("설정 화면에서 고친 내용") &&
            (await ui.value("input[name=settings-logs-historyLimit]")) === "50",
        leaveText,
    );
    await ui.click("되돌리기");
    await ui.clickSel('dialog[open] button[aria-label="닫기"]');
    await ui.until(`!document.querySelector("dialog[open]")`);
    await ui.click("+ 새 작업");
    f_Check(
        "새 작업 초안에 바뀐 기본값(checkers 12)",
        await ui.until(`document.querySelector("input[name=job-checkers]")?.value === "12"`),
    );
    await ui.click("취소", { inDialog: true });
    await ui.until(`!document.querySelector("dialog[open]")`);
    await f_Sleep(200);

    // ===== Phase 5: 비교 화면 (임시 원본·대상, 읽기 전용) =====
    await ui.clickJob("UI 작업");
    await ui.until(`document.querySelector("#job-title")?.textContent === "UI 작업"`);
    await ui.click("비교");
    const chipState = `[...document.querySelectorAll("section[aria-label='파일 목록'] button[aria-pressed]")]`;
    const f_Chip = (label) =>
        `${chipState}.find((b) => b.textContent.replace(/\\s+/g, " ").trim().startsWith(${js(label)}))`;
    const compared = await ui.until(
        `document.querySelector("section[aria-label='파일 목록'] tr[data-status]")`,
        20000,
    );
    const chipText = await a.evaluate(
        `${chipState}.map((b) => b.textContent.replace(/\\s+/g, " ").trim() + ":" + b.getAttribute("aria-pressed")).join(" | ")`,
    );
    f_Check(
        "비교 실행 → 상태 칩(추가 1·변경 1·대상만 1·같음 1, 같음은 꺼짐 / 보기 평면)",
        compared &&
            chipText.includes("추가1:true") &&
            chipText.includes("변경1:true") &&
            chipText.includes("대상만1:true") &&
            chipText.includes("오류0:true") &&
            chipText.includes("같음1:false") &&
            chipText.includes("트리:false") &&
            chipText.includes("평면:true"),
        compared ? chipText : (await ui.text()).slice(0, 300),
    );
    const f_Rows = () =>
        a.evaluate(
            `[...document.querySelectorAll("tr[data-status]")].map((r) => r.dataset.status).toSorted().join(",")`,
        );
    const f_Count = () =>
        a.evaluate(`document.querySelector("output[aria-live]")?.textContent ?? ""`);
    f_Check(
        "기본(같음 칩 꺼짐) → 동일 행 제외 3행",
        (await f_Rows()) === "modified,onlyDest,onlySource",
        await f_Rows(),
    );
    await a.evaluate(`(${f_Chip("같음")}).click()`);
    await f_Sleep(200);
    f_Check(
        "같음 칩 켬 → 4행",
        (await f_Rows()) === "equal,modified,onlyDest,onlySource" &&
            (await a.evaluate(`(${f_Chip("같음")}).getAttribute("aria-pressed")`)) === "true",
        `${await f_Rows()} / ${await f_Count()}`,
    );
    // 같음 칩을 다시 끄고, 추가·대상만 칩을 끄면 변경 1행만 남는다
    await a.evaluate(`(${f_Chip("같음")}).click()`);
    await a.evaluate(`(${f_Chip("추가")}).click()`);
    await a.evaluate(`(${f_Chip("대상만")}).click()`);
    await f_Sleep(200);
    f_Check("상태 칩(변경만) → 1행", (await f_Rows()) === "modified", await f_Rows());
    await a.evaluate(`(${f_Chip("추가")}).click()`);
    await a.evaluate(`(${f_Chip("대상만")}).click()`);
    await ui.fill("#compare-query", "EXTRA");
    f_Check(
        "경로 검색(대소문자 무시) → 대상만 1행",
        await ui.until(
            `[...document.querySelectorAll("tr[data-status]")].map((r) => r.dataset.status).join(",") === "onlyDest"`,
        ),
        await f_Rows(),
    );
    await ui.fill("#compare-query", "");
    await ui.click("편집");
    f_Check(
        "편집 모달로 돌아가기",
        await ui.until(`document.querySelector("input[name=name]")?.value === "UI 작업"`),
    );
    await ui.click("취소", { inDialog: true });
    await ui.until(`!document.querySelector("dialog[open]")`);
    const dstAfter = readdirSync(smokeDst).toSorted().join(",");
    f_Check(
        "비교는 대상 파일을 바꾸지 않음",
        dstAfter === "changed.txt,extra.txt,same.txt",
        dstAfter,
    );

    // ===== Phase 6: 실행 화면 (미리보기 → 복사 실행) =====
    // 미리보기는 작업 header의 더 보기 메뉴에서 연다
    await ui.clickSel('button[aria-label="작업 더 보기"]');
    await ui.until(`document.querySelector("[role=menu]")`);
    await ui.click("미리보기 실행");
    const dryShown = await ui.until(
        `document.querySelector("#job-preview-notice")?.innerText.includes("미리보기가 비교 결과와 같은 일을 합니다")`,
        20000,
    );
    f_Check(
        "미리보기 → 비교 결과와 같은 일을 한다는 안내",
        dryShown,
        await a.evaluate(`document.querySelector("#job-preview-notice")?.innerText ?? ""`),
    );
    f_Check(
        "미리보기는 대상 파일을 바꾸지 않음",
        readdirSync(smokeDst).toSorted().join(",") === "changed.txt,extra.txt,same.txt" &&
            readFileSync(join(smokeDst, "changed.txt"), "utf8") === "changed",
    );
    f_Check(
        "미리보기 뒤에도 복사 단추 활성(비교 결과 유지)",
        await ui.until(`document.querySelector("#job-sync")?.disabled === false`),
    );
    await ui.clickSel("#job-sync");
    await f_Sleep(200);
    const confirmText = await ui.dialogText();
    f_Check(
        "복사 실행 확인 창(일어날 일·부분 반영 안내)",
        confirmText.includes("대상에 1개 복사, 1개 덮어씀") &&
            confirmText.includes("이미 복사된 파일은 대상에 남습니다"),
        confirmText,
    );
    await ui.click("복사 실행", { inDialog: true });
    const copied = await ui.until(`document.body.innerText.includes("복사 완료")`, 20000);
    f_Check(
        "복사 실행 → 완료, 대상에 파일 반영(대상에만 있던 파일 유지)",
        copied &&
            readdirSync(smokeDst).toSorted().join(",") ===
                "changed.txt,extra.txt,new.txt,same.txt" &&
            readFileSync(join(smokeDst, "changed.txt"), "utf8") === "changed-longer",
        readdirSync(smokeDst).toSorted().join(","),
    );
    f_Check(
        "실행 후 복사 단추 다시 비활성(비교 결과 버림)",
        (await ui.until(`document.querySelector("#job-sync")?.disabled === true`)) &&
            (await ui.text()).includes("먼저 [비교]를 누르세요"),
    );
    const uiJob = (await a.evaluate("window.rclonegui.jobs.list()")).data.find(
        (j) => j.name === "UI 작업",
    );
    f_Check(
        "실제 실행은 lastRun 갱신(rev 그대로)",
        uiJob?.lastRun?.status === "success" && uiJob.rev === 0,
        JSON.stringify(uiJob?.lastRun),
    );
    f_Check(
        "실행 끝나면 run:getActive null·active-run.json 없음",
        (await a.evaluate("window.rclonegui.run.getActive()")).data === null &&
            !existsSync(join(userData, "active-run.json")),
    );
    // ===== Phase 8: 이력 탭(목록·상세·로그 끝부분) =====
    await a.evaluate(`document.querySelector("#job-open-history")?.click()`);
    const histRows = `document.querySelectorAll("table[aria-label='실행 이력'] tbody tr").length`;
    const histShown = await ui.until(`${histRows} >= 2`, 5000);
    const histText = await a.evaluate(
        `document.querySelector("table[aria-label='실행 이력']")?.innerText ?? ""`,
    );
    f_Check(
        "이력 탭: 미리보기·수동 복사 2건(최신순, 결과·요약)",
        histShown &&
            histText.includes("미리보기 완료") &&
            histText.includes("복사 완료") &&
            histText.includes("수동") &&
            histText.indexOf("복사 완료") < histText.indexOf("미리보기 완료"),
        histText.replace(/\s+/g, " "),
    );
    await ui.fill("#history-kind", "dryRun");
    f_Check("이력 종류 필터(미리보기) → 1건", await ui.until(`${histRows} === 1`));
    await ui.fill("#history-kind", "all");
    // 행마다 목록·정보·로그 링크가 있다 → 상세는 둘째(정보)
    await a.evaluate(
        `document.querySelectorAll("table[aria-label='실행 이력'] tbody tr button")[1]?.click()`,
    );
    const detailShown = await ui.until(
        `document.querySelector("dialog[open]")?.innerText.includes("rcloneGUI 실행 로그")`,
        5000,
    );
    const detailText = await ui.dialogText();
    f_Check(
        "이력 상세: 결과·통계·로그 끝부분(경로는 가림)",
        detailShown &&
            detailText.includes("복사 완료") &&
            detailText.includes("<원본>") &&
            !detailText.includes(smokeSrc),
        detailText.replace(/\s+/g, " ").slice(0, 300),
    );
    await ui.click("닫기", { inDialog: true });
    await ui.until(`!document.querySelector("dialog[open]")`);
    // ===== Phase 7: 동기화(삭제 포함) 실제 실행 =====
    const syncDst = join(smokeRoot, "sync-dst");
    mkdirSync(syncDst);
    writeFileSync(join(syncDst, "keep.txt"), "keep");
    const syncJob = await a.evaluate(
        `window.rclonegui.jobs.create({ ...${draft}, name: "sync 스모크", mode: "sync", source: ${js(smokeSrc)}, destination: ${js(syncDst)} })`,
    );
    await ui.clickJob("sync 스모크");
    await ui.until(`document.querySelector("#job-title")?.textContent === "sync 스모크"`);
    // 실행 단추 문구는 작업 방식을 따른다: sync는 "동기화: …", copy는 "복사: …"
    const f_RunReady = (verb) => `(() => {
        const b = document.querySelector("#job-sync");
        return b !== null && !b.disabled && b.textContent.startsWith(${js(`${verb}: `)});
    })()`;
    const syncReady = f_RunReady("동기화");
    await ui.click("비교");
    f_Check("sync 비교 → 동기화 단추 활성", await ui.until(syncReady, 20000));
    await ui.clickSel("#job-sync");
    await ui.until(`document.querySelector("dialog[open] #delete-confirm-ack")`);
    const delText = await ui.dialogText();
    f_Check(
        "삭제 확인 모달(삭제 수·샘플·대량 경고·빈 폴더 안내)",
        delText.includes("대상 파일 1개 중 1개 삭제") &&
            delText.includes("keep.txt") &&
            delText.includes("대량 삭제") &&
            delText.includes("빈 폴더"),
        delText.replace(/\s+/g, " "),
    );
    f_Check(
        "체크 전 실행 버튼 비활성, 체크 1개만으로도 비활성(대량)",
        (await ui.disabled("1개 삭제 포함 실행")).every(Boolean) &&
            (await a.evaluate(`(document.querySelector("#delete-confirm-ack").click(), true)`)) &&
            (await ui.disabled("1개 삭제 포함 실행")).every(Boolean),
    );
    await a.evaluate(`document.querySelector("#delete-confirm-large").click()`);
    f_Check(
        "두 체크 후 실행 버튼 활성",
        await ui.until(
            `[...document.querySelectorAll("dialog[open] button")].some((b) => b.textContent.trim() === "1개 삭제 포함 실행" && !b.disabled)`,
        ),
    );
    // 비교 뒤 대상에 파일을 더한다 → 사전 확인이 계획과 달라 실행하지 않아야 한다
    writeFileSync(join(syncDst, "late.txt"), "late");
    await ui.click("1개 삭제 포함 실행", { inDialog: true });
    const drifted = await ui.until(
        `document.querySelector("dialog[open]")?.innerText.includes("비교 뒤 바뀐 파일이 있습니다")`,
        20000,
    );
    const driftText = await ui.dialogText();
    f_Check(
        "사전 확인 불일치 → PLAN_DRIFT 모달(차이 표시), 대상 불변",
        drifted &&
            driftText.includes("삭제: 계획 1개") &&
            readdirSync(syncDst).toSorted().join(",") === "keep.txt,late.txt",
        driftText.replace(/\s+/g, " "),
    );
    // 안내가 떠 있는 동안 다른 작업으로 옮겨 고친다 → 다시 비교는 변경 버리기 확인 뒤 막힌 작업의 파일 목록으로 옮겨 비교한다
    await ui.clickJob("UI 작업");
    await ui.click("편집");
    await ui.until(`document.querySelector("input[name=name]")?.value === "UI 작업"`);
    await ui.fill("input[name=name]", "UI 작업 수정");
    await ui.clickDialog("다시 비교");
    f_Check(
        "다른 작업을 고친 채 다시 비교 → 변경 버리기 확인",
        await ui.until(
            `[...document.querySelectorAll("dialog[open]")].some((d) => d.innerText.includes("변경 버리고 이동"))`,
        ),
        await ui.dialogsText(),
    );
    await ui.clickDialog("변경 버리고 이동");
    f_Check(
        "다시 비교 → 막힌 작업(sync 스모크)·파일 목록으로 옮겨 비교, 동기화 단추 활성",
        (await ui.until(`!document.querySelector("dialog[open]")`)) &&
            (await ui.until(syncReady, 20000)) &&
            (await a.evaluate(`document.querySelector("#job-title")?.textContent`)) ===
                "sync 스모크" &&
            (await a.evaluate(
                `document.querySelector("#job-tab-files")?.getAttribute("aria-selected")`,
            )) === "true",
        (await ui.text()).slice(0, 300),
    );
    await ui.clickSel("#job-sync");
    await ui.until(`document.querySelector("dialog[open] #delete-confirm-ack")`);
    await a.evaluate(`document.querySelector("#delete-confirm-ack").click()`);
    await a.evaluate(`document.querySelector("#delete-confirm-large")?.click()`);
    await f_Sleep(100);
    f_Check(
        "다시 연 모달은 새 삭제 수(2개)",
        await ui.click("2개 삭제 포함 실행", { inDialog: true }),
        await ui.dialogText(),
    );
    const synced = await ui.until(`document.body.innerText.includes("동기화 완료")`, 20000);
    f_Check(
        "동기화 실행 → 완료, 대상이 원본과 같음",
        synced &&
            readdirSync(syncDst).toSorted().join(",") ===
                readdirSync(smokeSrc).toSorted().join(",") &&
            readFileSync(join(syncDst, "changed.txt"), "utf8") === "changed-longer",
        readdirSync(syncDst).toSorted().join(","),
    );
    const syncHist = (await a.evaluate("window.rclonegui.jobs.list()")).data.find(
        (j) => j.name === "sync 스모크",
    );
    f_Check(
        "sync lastRun success·active-run 없음",
        syncHist?.lastRun?.status === "success" && !existsSync(join(userData, "active-run.json")),
        JSON.stringify(syncHist?.lastRun),
    );
    await a.evaluate(`window.rclonegui.jobs.remove(${js(syncJob.data?.id)})`);
    await f_Sleep(300);

    // ===== INT-005 AC-13: 실행 중 rclone을 바깥에서 강제 종료(Stop-Process) =====
    // 작업 옵션에 --bwlimit이 없으므로 로컬 복사가 몇 초 걸리도록 작은 파일을 많이 만든다
    const killSrc = join(smokeRoot, "kill-src");
    const killDst = join(smokeRoot, "kill-dst");
    mkdirSync(killDst, { recursive: true });
    for (let i = 0; i < 6000; i += 1) {
        const dir = join(killSrc, `d${f_Pad2(i % 30)}`);
        mkdirSync(dir, { recursive: true });
        writeFileSync(
            join(dir, `f${String(i).padStart(4, "0")}.bin`),
            Buffer.alloc(16 * 1024, i % 251),
        );
    }
    const killJob = await a.evaluate(
        `window.rclonegui.jobs.create({ ...${draft}, name: "외부 종료 스모크", source: ${js(killSrc)}, destination: ${js(killDst)},
            options: { checkers: 1, transfers: 1, fastList: false, skipLinks: true, ignoreErrors: false,
                checkHashes: false, modtimeToleranceMs: 2000, preflightBeforeDestructive: true } })`,
    );
    f_Check(
        "AC-13 준비: 외부 종료 스모크 작업 생성",
        killJob.ok,
        JSON.stringify(killJob).slice(0, 200),
    );
    await ui.clickJob("외부 종료 스모크");
    await ui.until(`document.querySelector("#job-title")?.textContent === "외부 종료 스모크"`);
    await ui.click("비교");
    const killReady = await ui.until(f_RunReady("복사"), 120_000);
    f_Check("AC-13 준비: 비교 완료·복사 실행 활성", killReady, (await ui.text()).slice(0, 200));
    await ui.clickSel("#job-sync");
    await ui.until(`document.querySelector("dialog[open] button")`);
    await ui.click("복사 실행", { inDialog: true });
    // active-run.json에 pid가 기록되면 바깥에서 강제 종료한다(앱 중지 경로가 아니라 Stop-Process)
    let killPid = 0;
    for (let i = 0; i < 300 && !killPid; i += 1) {
        try {
            killPid = JSON.parse(readFileSync(join(userData, "active-run.json"), "utf8")).pid ?? 0;
        } catch {
            // 아직 기록 전이다
        }
        if (!killPid) await f_Sleep(20);
    }
    f_Check("AC-13 준비: 실행 중 rclone pid 확인", killPid > 0, `pid=${killPid}`);
    const stop = await f_PowerShell([
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Stop-Process -Id ${killPid} -Force`,
    ]);
    f_Check(
        "AC-13: rclone을 바깥에서 Stop-Process -Force로 종료",
        stop.code === 0,
        stop.text.trim(),
    );
    const killShown = await ui.until(
        `document.body.innerText.includes("rclone이 외부에서 종료된 것으로 보입니다")`,
        30_000,
    );
    const killActive = await a.evaluate("window.rclonegui.run.getActive()");
    const killList = await a.evaluate("window.rclonegui.history.list({ limit: 1 })");
    const killRec = killList.ok ? (killList.data[0] ?? null) : null;
    f_Check(
        "AC-13: 실행 결과 화면에 외부 종료 문구, 진행 중 실행 없음",
        killShown && killActive.ok && killActive.data === null,
        JSON.stringify(killActive).slice(0, 200),
    );
    f_Check(
        "AC-13: 이력 레코드 status failed·code RCLONE_KILLED·exitCode -1",
        killRec?.status === "failed" &&
            killRec?.error?.code === "RCLONE_KILLED" &&
            killRec?.exitCode === -1 &&
            (killRec?.error?.message ?? "").includes("rclone이 외부에서 종료된 것으로 보입니다"),
        JSON.stringify({ status: killRec?.status, error: killRec?.error, exit: killRec?.exitCode }),
    );
    const killLogPath =
        killRec?.logFile === null || killRec?.logFile === undefined
            ? null
            : join(userData, "logs", killRec.logFile);
    const killLog =
        killLogPath !== null && existsSync(killLogPath) ? readFileSync(killLogPath, "utf8") : "";
    f_Check(
        "AC-13: 실행 로그 끝 줄이 exit=-1(0xFFFFFFFF)",
        /# 종료: .* exit=-1\(0xFFFFFFFF\)/.test(killLog.trimEnd().split("\n").at(-1) ?? ""),
        (killLog.trimEnd().split("\n").at(-1) ?? "").slice(0, 200),
    );
    await a.evaluate(`document.querySelector("#job-open-history")?.click()`);
    await ui.until(
        `document.querySelectorAll("table[aria-label='실행 이력'] tbody tr").length >= 1`,
        5000,
    );
    const killBadgeTitle = await a.evaluate(
        `document.querySelector("table[aria-label='실행 이력'] tbody tr td span[title]")?.getAttribute("title") ?? ""`,
    );
    f_Check(
        "AC-13: 이력 목록 배지 title에 외부 종료 문구",
        killBadgeTitle.includes("rclone이 외부에서 종료된 것으로 보입니다"),
        killBadgeTitle.slice(0, 200),
    );
    // 행마다 목록·정보·로그 링크가 있다 → 상세는 둘째(정보)
    await a.evaluate(
        `document.querySelectorAll("table[aria-label='실행 이력'] tbody tr button")[1]?.click()`,
    );
    const killDetailShown = await ui.until(
        `document.querySelector("dialog[open]")?.innerText.includes("rclone이 외부에서 종료된 것으로 보입니다")`,
        5000,
    );
    const killDetailText = await ui.dialogText();
    f_Check(
        "AC-13: 이력 상세에 외부 종료 문구·종료 코드 -1 (0xFFFFFFFF)",
        killDetailShown && killDetailText.includes("-1 (0xFFFFFFFF)"),
        killDetailText.replace(/\s+/g, " ").slice(0, 300),
    );
    await ui.click("닫기", { inDialog: true });
    await ui.until(`!document.querySelector("dialog[open]")`);
    f_Check(
        "AC-13: 외부 종료까지 renderer 콘솔 오류 0건",
        a.consoleErrors.length === 0,
        a.consoleErrors.join(" | "),
    );
    if (killJob.ok) await a.evaluate(`window.rclonegui.jobs.remove(${js(killJob.data?.id)})`);
    await f_Sleep(300);

    // ===== 취소로 남은 임시 파일(.partial) 표시: 비교 목록·삭제 확인 창 (가짜 .partial, 사용자 파일 report.partial은 아님) =====
    const partSrc = join(smokeRoot, "partial-src");
    const partDst = join(smokeRoot, "partial-dst");
    mkdirSync(partSrc);
    mkdirSync(partDst);
    writeFileSync(join(partSrc, "a.txt"), "a");
    writeFileSync(join(partDst, "x.bin.0123abcd.partial"), "partial");
    writeFileSync(join(partDst, "report.partial"), "user");
    const partJob = await a.evaluate(
        `window.rclonegui.jobs.create({ ...${draft}, name: "partial 스모크", mode: "sync", source: ${js(partSrc)}, destination: ${js(partDst)} })`,
    );
    await ui.clickJob("partial 스모크");
    await ui.until(`document.querySelector("#job-title")?.textContent === "partial 스모크"`);
    await ui.click("비교");
    await ui.until(syncReady, 20000);
    const partRows = await a.evaluate(
        `[...document.querySelectorAll("tr[data-status=onlyDest]")].map((r) => r.cells[0]?.innerText ?? "")`,
    );
    const BADGE = "취소로 남은 임시 파일";
    f_Check(
        ".partial 표시: 비교 목록에서 x.bin.0123abcd.partial만 ‘취소로 남은 임시 파일’",
        partRows.length === 2 &&
            partRows.some((t) => t.includes("x.bin.0123abcd.partial") && t.includes(BADGE)) &&
            partRows.some((t) => t.includes("report.partial") && !t.includes(BADGE)),
        JSON.stringify(partRows),
    );
    await ui.clickSel("#job-sync");
    await ui.until(`document.querySelector("dialog[open] #delete-confirm-ack")`);
    const partSamples = await a.evaluate(
        `[...document.querySelectorAll("dialog[open] details li")].map((li) => li.innerText)`,
    );
    f_Check(
        ".partial 표시: 삭제 확인 창 샘플에도 같은 표시(report.partial은 없음)",
        partSamples.length === 2 &&
            partSamples.some((t) => t.includes("x.bin.0123abcd.partial") && t.includes(BADGE)) &&
            partSamples.some((t) => t.includes("report.partial") && !t.includes(BADGE)),
        JSON.stringify(partSamples),
    );
    await ui.click("취소", { inDialog: true });
    await ui.until(`!document.querySelector("dialog[open]")`);
    f_Check(
        ".partial 표시만 하고 대상은 그대로",
        readdirSync(partDst).toSorted().join(",") === "report.partial,x.bin.0123abcd.partial",
        readdirSync(partDst).toSorted().join(","),
    );
    await a.evaluate(`window.rclonegui.jobs.remove(${js(partJob.data?.id)})`);
    await f_Sleep(300);

    // ===== Phase 8: 설정(트레이·로그인 시작·이력 비우기)·일시정지 =====
    const pausePatch = await a.evaluate(
        `window.rclonegui.settings.update({ scheduler: { paused: true } })`,
    );
    f_Check(
        "settings:update로 일시정지 변경 거부(VALIDATION)",
        !pausePatch.ok && pausePatch.error.code === "VALIDATION",
    );
    await ui.click("설정");
    await ui.until(`document.querySelector("#settings-launch-at-login")`);
    const appSettingsText = await ui.text();
    const trayOn =
        (await a.evaluate(`document.querySelector("#settings-minimize-to-tray")?.checked`)) ===
        true;
    const loginDisabled = await a.evaluate(
        `document.querySelector("#settings-launch-at-login")?.disabled`,
    );
    if (PACKAGED) {
        f_Check(
            "설정: 트레이 숨김(기본 켜짐)·로그인 시 시작(설치본은 활성·기본 꺼짐)",
            trayOn &&
                loginDisabled === false &&
                (await a.evaluate(
                    `document.querySelector("#settings-launch-at-login")?.checked`,
                )) === false &&
                appSettingsText.includes("창을 띄우지 않고 트레이에서 시작"),
        );
        if (LOGIN_ITEM) {
            const loginOn = await a.evaluate(
                `window.rclonegui.settings.update({ ui: { launchAtLogin: true } })`,
            );
            f_Check(
                "설정: 로그인 시 시작 켜기(--login-item)",
                loginOn.ok && loginOn.data.ui.launchAtLogin === true,
            );
        }
    } else {
        f_Check(
            "설정: 트레이 숨김(기본 켜짐)·로그인 시 시작(개발 실행은 비활성+이유)",
            trayOn &&
                loginDisabled === true &&
                appSettingsText.includes("개발 실행에서는 바꿀 수 없습니다"),
        );
    }
    const histBefore = (await a.evaluate("window.rclonegui.history.list()")).data?.length ?? 0;
    await ui.click("이력 비우기…");
    await ui.until(`document.querySelector("dialog[open] #clear-history-logs")`);
    f_Check(
        "이력 비우기 확인 창: 로그 파일 삭제는 기본 해제",
        (await a.evaluate(`document.querySelector("#clear-history-logs").checked`)) === false,
    );
    await ui.click("이력 모두 지우기", { inDialog: true });
    const cleared = await ui.untilAsync(
        `window.rclonegui.history.list().then((r) => r.ok && r.data.length === 0)`,
        5000,
    );
    f_Check(
        "이력 비우기 → 이력 0건, 로그 파일은 남김",
        histBefore >= 3 &&
            cleared &&
            readdirSync(join(userData, "logs")).some((n) => n.startsWith("run-")),
        `before=${histBefore}`,
    );
    // 설정 모달을 닫고 상단 막대의 일시정지를 누른다
    await ui.clickSel('dialog[open] button[aria-label="닫기"]');
    await ui.until(`!document.querySelector("dialog[open]")`);
    await ui.click("자동 실행 일시정지");
    f_Check(
        "상단 막대 일시정지 → scheduler 상태 paused·문구",
        (await ui.untilAsync(
            `window.rclonegui.scheduler.getState().then((r) => r.data?.paused === true)`,
        )) && (await ui.until(`document.body.innerText.includes("자동 실행 일시정지됨")`)),
    );
    // 공용 제외 패턴 IPC: 추가 → 같은 패턴은 기존 행 → #시작 허용 → 쓰는 작업 없이 삭제
    const exA = await a.evaluate(`window.rclonegui.excludes.create("  smoke-tmp/**  ")`);
    const exB = await a.evaluate(`window.rclonegui.excludes.create("smoke-tmp/**")`);
    const exHash = await a.evaluate(`window.rclonegui.excludes.create("#주석")`);
    f_Check(
        "excludes:create 공백 정리·중복은 기존 패턴(created:false)·#시작 허용",
        exA.ok &&
            exA.data.created === true &&
            exA.data.item.pattern === "smoke-tmp/**" &&
            exB.ok &&
            exB.data.created === false &&
            exB.data.item.id === exA.data.item.id &&
            exHash.ok &&
            exHash.data.created === true &&
            exHash.data.item.pattern === "#주석",
    );
    const exDel = exA.ok
        ? await a.evaluate(
              `window.rclonegui.excludes.remove({ id: ${JSON.stringify(exA.data.item.id)}, confirmedJobIds: [] })`,
          )
        : { ok: false };
    const exHashDel = exHash.ok
        ? await a.evaluate(
              `window.rclonegui.excludes.remove({ id: ${JSON.stringify(exHash.data.item.id)}, confirmedJobIds: [] })`,
          )
        : { ok: false };
    const exList = await a.evaluate("window.rclonegui.excludes.list()");
    f_Check(
        "excludes:delete(쓰는 작업 없음) → 목록에서 빠짐",
        exDel.ok && exHashDel.ok && exList.ok && exList.data.length === 0,
    );
    const errors1 = [...a.consoleErrors];
    let errorsB = [];
    let errorsC = [];
    await f_Close(a);
    const schema = f_ReadSchema(userData);
    const backups = existsSync(join(userData, "db-backups"))
        ? readdirSync(join(userData, "db-backups"))
        : [];
    f_Check(
        "v1 저장소 → v4(연결 테이블·그룹 표)·pre-v2 백업",
        schema.version === 4 &&
            schema.hasLinks &&
            schema.hasGroups &&
            backups.some((n) => /^rclonegui-store-pre-v2-\d{8}-\d{6}\.sqlite$/.test(n)),
        `${JSON.stringify(schema)} ${backups.join(",")}`,
    );

    // 2회차는 개발 실행 전용 환경 변수로 tick을 1초로 줄이고 종료 확인 창에 "종료"로 답한다
    const b = await f_Launch(userData, {
        env: { RCLONEGUI_DEV_TICK_MS: "1000", RCLONEGUI_DEV_QUIT_CHOICE: "quit" },
    });
    const jobs = await b.evaluate("window.rclonegui.jobs.list()");
    const names = jobs.ok ? jobs.data.map((j) => j.name).toSorted() : [];
    f_Check(
        "재시작 후 작업 유지",
        names.length === 2 && names.includes("스모크") && names.includes("UI 작업"),
        names.join(","),
    );
    const uiJobAfter = jobs.ok ? jobs.data.find((j) => j.name === "UI 작업") : null;
    f_Check(
        "재시작 후 lastRun 유지·active-run 없음·실행 없음",
        uiJobAfter?.lastRun?.status === "success" &&
            !existsSync(join(userData, "active-run.json")) &&
            (await b.evaluate("window.rclonegui.run.getActive()")).data === null,
        JSON.stringify(uiJobAfter?.lastRun),
    );
    const settings = await b.evaluate("window.rclonegui.settings.get()");
    f_Check(
        "재시작 후 설정 유지",
        settings.ok && settings.data.ui.theme === "light" && settings.data.defaults.checkers === 12,
    );
    f_Check(
        "저장된 테마(라이트) 적용",
        (await b.evaluate("document.documentElement.dataset.theme")) === "light",
    );
    // 선택은 메모리만: 재시작하면 이름순(ko) 첫 작업
    f_Check(
        "재시작 후 이름순 첫 작업 자동 선택",
        await f_Ui(b).until(`document.querySelector("#job-title")?.textContent === "스모크"`),
    );

    // ===== Phase 8: 일시정지 유지 → 재개 → 1분 주기 자동 실행 =====
    const bUi = f_Ui(b);
    f_Check(
        "재시작 후 일시정지 유지(설정·상단 막대)",
        settings.data.scheduler.paused === true &&
            (await bUi.until(`document.body.innerText.includes("자동 실행 일시정지됨")`)),
    );
    if (PACKAGED) {
        // 설치본은 개발 실행 전용 환경 변수(tick 단축·종료 확인 자동 응답)를 무시한다:
        // 자동 실행·실행 중 종료·3회차는 건너뛰고 창 X 숨김과 second-instance만 확인한다
        const exitedP = new Promise((r) => b.child.once("exit", () => r(true)));
        await f_SendClose(b.child.pid);
        await f_Sleep(1000);
        const aliveAfterHideP = await Promise.race([
            exitedP.then(() => false),
            f_Sleep(200).then(() => true),
        ]);
        f_Check(
            "설치본: 창 X(트레이 켜짐) → 창 숨김, 앱 계속",
            aliveAfterHideP && !(await f_WindowShown(b.child.pid)),
        );
        await f_SecondInstance(userData);
        let shownAgainP = false;
        for (let i = 0; i < 20 && !shownAgainP; i += 1) {
            await f_Sleep(200);
            shownAgainP = await f_WindowShown(b.child.pid);
        }
        f_Check("설치본: 두 번째 실행(second-instance) → 숨긴 창 다시 표시", shownAgainP);
        errorsB = [...b.consoleErrors];
        await f_Close(b);
    } else {
        await bUi.click("자동 실행 재개");
        await bUi.untilAsync(
            `window.rclonegui.scheduler.getState().then((r) => r.data?.paused === false)`,
        );
        const autoCopyDst = join(smokeRoot, "auto-copy-dst");
        const autoSyncDst = join(smokeRoot, "auto-sync-dst");
        mkdirSync(autoCopyDst);
        mkdirSync(autoSyncDst);
        writeFileSync(join(autoSyncDst, "extra.txt"), "extra");
        const autoOn = `autoSync: { enabled: true, intervalMinutes: 1, allowDeletes: false, kind: "interval", timeOfDay: "09:00", weekdays: 62, backend: "app" }`;
        const autoCopy = await b.evaluate(
            `window.rclonegui.jobs.create({ ...${draft}, name: "자동 copy", source: ${js(smokeSrc)}, destination: ${js(autoCopyDst)}, ${autoOn} })`,
        );
        const autoSync = await b.evaluate(
            `window.rclonegui.jobs.create({ ...${draft}, name: "자동 sync", mode: "sync", source: ${js(smokeSrc)}, destination: ${js(autoSyncDst)}, ${autoOn} })`,
        );
        const autoCreatedAt = Date.now();
        f_Check(
            "자동 실행 켠 작업: nextRunAt = 만든 시각 + 1분, 상단 막대에 다음 자동 실행",
            autoCopy.ok &&
                autoSync.ok &&
                Math.abs(Date.parse(autoCopy.data.autoSync.nextRunAt) - (autoCreatedAt + 60_000)) <
                    5000 &&
                (await bUi.until(`document.body.innerText.includes("다음 자동 실행")`)),
            JSON.stringify(autoCopy.data?.autoSync),
        );
        const autoRecs = `window.rclonegui.history.list().then((r) => (r.data ?? []).filter((x) => x.trigger === "scheduler"))`;
        const autoDone = await bUi.untilAsync(
            `${autoRecs}.then((l) => l.length >= 2)`,
            120_000,
            1000,
        );
        const autoList = await b.evaluate(autoRecs);
        const autoCopyRec = autoList.find((r) => r.jobId === autoCopy.data?.id);
        const autoSyncRec = autoList.find((r) => r.jobId === autoSync.data?.id);
        f_Check(
            "1분 주기 자동 실행: copy 반영(이력 자동·완료)",
            autoDone &&
                autoCopyRec?.status === "success" &&
                readdirSync(autoCopyDst).toSorted().join(",") ===
                    readdirSync(smokeSrc).toSorted().join(","),
            JSON.stringify(autoCopyRec?.status) + readdirSync(autoCopyDst).join(","),
        );
        f_Check(
            "자동 sync + 삭제 허용 끔 → blocked 이력, 대상 불변",
            autoSyncRec?.status === "blocked" &&
                autoSyncRec.error?.message.includes("삭제를 허용하지 않아") &&
                readdirSync(autoSyncDst).join(",") === "extra.txt",
            JSON.stringify(autoSyncRec?.error),
        );
        await bUi.untilAsync(
            `window.rclonegui.jobs.list().then((r) => r.data.filter((j) => j.name.startsWith("자동 ")).every((j) => j.autoSync.lastAutoRunAt !== null))`,
            5000,
        );
        const autoJobs = (await b.evaluate("window.rclonegui.jobs.list()")).data.filter((j) =>
            j.name.startsWith("자동 "),
        );
        f_Check(
            "자동 실행 뒤 다음 예약 = 끝난 시각 + 1분, lastAutoRunAt 기록, lastRun 갱신",
            autoJobs.length === 2 &&
                autoJobs.every(
                    (j) =>
                        j.autoSync.lastAutoRunAt !== null &&
                        Date.parse(j.autoSync.nextRunAt) - Date.parse(j.autoSync.lastAutoRunAt) ===
                            60_000 &&
                        j.lastRun !== null,
                ),
            JSON.stringify(autoJobs.map((j) => [j.autoSync, j.lastRun?.status])),
        );
        // 이후 시나리오를 방해하지 않도록 일시정지(재시작 후 유지·예약 유지 확인용)
        await bUi.click("자동 실행 일시정지");
        await bUi.untilAsync(
            `window.rclonegui.scheduler.getState().then((r) => r.data?.paused === true)`,
        );
        const autoNextBefore = Object.fromEntries(
            autoJobs.map((j) => [j.id, j.autoSync.nextRunAt]),
        );
        const autoCountBefore = autoList.length;

        // ===== 실행 중 앱 종료: 창 X는 트레이로 숨김(실행 계속), 트레이를 끄면 종료 확인 → 취소 뒤 종료 =====
        // 작은 파일 3000개를 transfers 1로 복사해 실행 중에 창을 닫는다(앱에는 대역폭 제한 옵션이 없다)
        const quitSrc = join(smokeRoot, "quit-src");
        const quitDst = join(smokeRoot, "quit-dst");
        mkdirSync(quitSrc);
        mkdirSync(quitDst);
        for (let i = 0; i < QUIT_FILES; i += 1) {
            writeFileSync(
                join(quitSrc, `f${String(i).padStart(4, "0")}.bin`),
                Buffer.alloc(4096, i),
            );
        }
        const quitJob = await b.evaluate(
            `window.rclonegui.jobs.create({ ...${draft}, name: "종료 스모크", source: ${js(quitSrc)}, destination: ${js(quitDst)}, options: { ...${draft}.options, checkers: 1, transfers: 1 } })`,
        );
        const quitJobId = quitJob.data?.id;
        const quitCmp = await b.evaluate(`window.rclonegui.compare.run(${js(quitJobId)})`);
        const quitStart = await b.evaluate(
            `window.rclonegui.run.start({ jobId: ${js(quitJobId)}, dryRun: false, planToken: ${js(quitCmp.data?.planToken ?? "")}, confirmedDeletes: 0 })`,
        );
        const activeRunFile = join(userData, "active-run.json");
        await bUi.until(
            `window.rclonegui.run.getActive().then((r) => r.data?.phase === "transferring")`,
            20000,
        );
        for (let t = 0; t < 50 && !existsSync(activeRunFile); t += 1) await f_Sleep(100);
        const activeRec = existsSync(activeRunFile)
            ? JSON.parse(readFileSync(activeRunFile, "utf8"))
            : null;
        const runningBeforeQuit =
            quitStart.ok && (await b.evaluate("window.rclonegui.run.getActive()")).data !== null;
        f_Check(
            "종료 전: 실제 copy 실행 중·active-run.json에 rclone pid",
            runningBeforeQuit && Number.isInteger(activeRec?.pid),
            JSON.stringify({ quitStart, activeRec }),
        );
        const exitedB = new Promise((r) => b.child.once("exit", () => r(true)));
        // 트레이 숨김(기본 켜짐): 창을 닫아도 앱·실행은 계속된다
        await f_SendClose(b.child.pid);
        await f_Sleep(1000);
        const aliveAfterHide = await Promise.race([
            exitedB.then(() => false),
            f_Sleep(200).then(() => true),
        ]);
        f_Check(
            "실행 중 창 X(트레이 켜짐) → 창 숨김, 앱·실행 계속",
            aliveAfterHide &&
                !(await f_WindowShown(b.child.pid)) &&
                (await b.evaluate("window.rclonegui.run.getActive()")).data !== null,
        );
        // 단일 인스턴스: 한 번 더 띄우면 새 프로세스는 끝나고 숨긴 창이 다시 보인다
        await f_SecondInstance(userData);
        let shownAgain = false;
        for (let i = 0; i < 20 && !shownAgain; i += 1) {
            await f_Sleep(200);
            shownAgain = await f_WindowShown(b.child.pid);
        }
        f_Check("두 번째 실행(second-instance) → 숨긴 창 다시 표시", shownAgain);
        // 트레이를 끄면 창 X가 종료 흐름(확인 창 → 취소 → 최대 10초 대기)을 탄다
        await b.evaluate(`window.rclonegui.settings.update({ ui: { minimizeToTray: false } })`);
        errorsB = [...b.consoleErrors];
        await f_SendClose(b.child.pid);
        const quitStartedAt = Date.now();
        const quitOk = await Promise.race([exitedB, f_Sleep(QUIT_TIMEOUT_MS).then(() => false)]);
        const quitMs = Date.now() - quitStartedAt;
        b.ws.close();
        if (!quitOk) await f_Close(b);
        const rcloneLeft = activeRec ? await f_PidAlive(activeRec.pid) : true;
        const quitHist = f_ReadRunRecord(userData, activeRec?.runId);
        const copiedCount = readdirSync(quitDst).length;
        f_Check(
            "트레이 끈 채 실행 중 창 닫기 → 종료 확인(종료) → 실행 취소 후 앱 종료",
            quitOk && quitMs < QUIT_TIMEOUT_MS,
            `quitOk=${quitOk} ${quitMs}ms`,
        );
        f_Check(
            "종료 뒤 rclone 프로세스 없음·active-run.json 없음",
            !rcloneLeft && !existsSync(activeRunFile),
            `pid=${activeRec?.pid} alive=${rcloneLeft}`,
        );
        f_Check(
            "종료 뒤 이력은 canceled(중단됨 아님)·전송 시작 기록·대상은 일부만 복사",
            quitHist?.status === "canceled" &&
                quitHist?.transferStarted === true &&
                copiedCount < QUIT_FILES,
            `status=${quitHist?.status} transferStarted=${quitHist?.transferStarted} copied=${copiedCount}`,
        );

        const cLaunchedAt = Date.now();
        const c = await f_Launch(userData, { env: { RCLONEGUI_DEV_TICK_MS: "1000" } });
        const notices = await c.evaluate("window.rclonegui.app.getNotices()");
        const quitJobAfter = (await c.evaluate("window.rclonegui.jobs.list()")).data.find(
            (j) => j.id === quitJobId,
        );
        f_Check(
            "재시작: 중단됨 안내 없음·실행 없음·lastRun canceled",
            notices.ok &&
                !notices.data.some((n) => n.message.includes("중단됨")) &&
                (await c.evaluate("window.rclonegui.run.getActive()")).data === null &&
                quitJobAfter?.lastRun?.status === "canceled",
            JSON.stringify({ notices: notices.data, lastRun: quitJobAfter?.lastRun }),
        );
        // 재시작: 일시정지 유지, 미래 예약은 그대로·지난 예약은 시작 + 60초(몰아서 실행하지 않음), 중복 실행 없음
        await f_Sleep(3000);
        const cState = await c.evaluate("window.rclonegui.scheduler.getState()");
        const cJobs = (await c.evaluate("window.rclonegui.jobs.list()")).data.filter((j) =>
            j.name.startsWith("자동 "),
        );
        const cAuto = (await c.evaluate("window.rclonegui.history.list()")).data.filter(
            (r) => r.trigger === "scheduler",
        );
        f_Check(
            "재시작 후 일시정지·자동 실행 예약 유지, 중복 실행 없음",
            cState.data?.paused === true &&
                cJobs.length === 2 &&
                cJobs.every((j) => {
                    const before = autoNextBefore[j.id];
                    const now = Date.parse(j.autoSync.nextRunAt);
                    return Date.parse(before) > cLaunchedAt
                        ? j.autoSync.nextRunAt === before
                        : now >= cLaunchedAt + 55_000;
                }) &&
                cAuto.length === autoCountBefore,
            JSON.stringify({
                paused: cState.data?.paused,
                autoNextBefore,
                cJobs: cJobs.map((j) => j.autoSync.nextRunAt),
                cAuto: cAuto.length,
            }),
        );
        // 전송 중 취소한 기록의 이력 상세에는 .partial 안내가 보인다
        const cUi = f_Ui(c);
        await cUi.clickJob("종료 스모크");
        await cUi.until(`document.querySelector("#job-title")?.textContent === "종료 스모크"`);
        await c.evaluate(`document.querySelector("#job-open-history")?.click()`);
        await cUi.until(
            `document.querySelectorAll("table[aria-label='실행 이력'] tbody tr button").length === 3`,
        );
        await c.evaluate(
            `document.querySelectorAll("table[aria-label='실행 이력'] tbody tr button")[1]?.click()`,
        );
        const quitDetail = await cUi.until(
            `document.querySelector("dialog[open]")?.innerText.includes("임시 파일(.partial)이 남을 수 있습니다")`,
            5000,
        );
        f_Check(
            "전송 중 취소한 기록의 이력 상세 → .partial 안내",
            quitDetail,
            (await cUi.dialogText()).replace(/\s+/g, " ").slice(0, 300),
        );
        await cUi.click("닫기", { inDialog: true });
        await f_Sleep(300);
        errorsC = [...c.consoleErrors];
        await f_Close(c);
    }

    // ===== 4회차: --hidden(로그인 시 시작)이면 창을 보이지 않는다 =====
    const d = await f_Launch(userData, { args: ["--hidden"] });
    await f_Sleep(1000);
    f_Check(
        "--hidden 시작 → 창 미표시(화면은 로드됨)",
        !(await f_WindowShown(d.child.pid)) &&
            (await d.evaluate("document.querySelector('h1')?.textContent")) === "rcloneGUI",
    );
    await f_Sleep(300);
    const errors = [...errors1, ...errorsB, ...errorsC, ...d.consoleErrors];
    f_Check("콘솔 오류 0건", errors.length === 0, errors.join(" | "));
    await f_Close(d);

    // ===== 5회차(--os-schedule, 설치본만): Windows 작업 스케줄러 예약 =====
    if (OS_SCHEDULE) await f_OsScheduleRound(draft);
} finally {
    // Electron·SQLite 핸들이 잠시 남아 EPERM이 날 수 있다. 결과 출력을 막지 않도록 재시도한 뒤 넘긴다
    for (const dir of [userData, smokeRoot]) {
        try {
            rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        } catch (e) {
            console.warn(`임시 폴더 정리 생략(${e?.code ?? e}): ${dir}`);
        }
    }
}

/** 5회차. 자세한 순서는 파일 머리말(--os-schedule) */
async function f_OsScheduleRound(draft) {
    const osUserData = mkdtempSync(join(tmpdir(), "rclonegui-smoke-os-"));
    const osSrc = join(smokeRoot, "os-src");
    const osDst = join(smokeRoot, "os-dst");
    mkdirSync(osSrc);
    mkdirSync(osDst);
    writeFileSync(join(osSrc, "os.txt"), "os");
    const osEnv = { RCLONEGUI_OS_SCHEDULER_TEST: "1" };
    const appLog = join(osUserData, "logs", "app.log");
    const readLog = () => (existsSync(appLog) ? readFileSync(appLog, "utf8") : "");
    const osErrors = [];
    let jobId = null;
    /** 남겨도 되는(약 24시간 뒤 발화하는) 매일 예약으로 바꿨는지 */
    let safeToKeep = false;
    let app = null;
    try {
        app = await f_Launch(osUserData, { env: osEnv });
        const ui = f_Ui(app);
        // 새 임시 프로필은 로그인 시 시작이 꺼져 있어 시작 때 Run 값을 지운다 → --login-item이면 다시 켠다
        if (LOGIN_ITEM) {
            await app.evaluate(`window.rclonegui.settings.update({ ui: { launchAtLogin: true } })`);
        }
        const st = await app.evaluate("window.rclonegui.scheduler.osStatus()");
        f_Check(
            "OS 예약: 설치본 + 스모크 허용(RCLONEGUI_OS_SCHEDULER_TEST)이면 쓸 수 있음",
            st.ok && st.data.available === true,
            JSON.stringify(st),
        );
        // 매일 지금 − 2분 → OS 예약의 다음 발화는 약 24시간 뒤(스모크 중 실제로 발화하지 않음)
        const t = new Date(Date.now() - 2 * 60_000);
        const hhmm = `${f_Pad2(t.getHours())}:${f_Pad2(t.getMinutes())}`;
        const daily = (backend) =>
            `autoSync: { enabled: true, intervalMinutes: 5, allowDeletes: false, kind: "daily", timeOfDay: ${js(hhmm)}, weekdays: 62, backend: ${js(backend)} }`;
        const appAuto = `autoSync: { enabled: true, intervalMinutes: 600, allowDeletes: false, kind: "interval", timeOfDay: "09:00", weekdays: 62, backend: "app" }`;
        const created = await app.evaluate(
            `window.rclonegui.jobs.create({ ...${draft}, name: "OS 예약", source: ${js(osSrc)}, destination: ${js(osDst)}, excludes: [], ${daily("app")} })`,
        );
        jobId = created.ok ? created.data.id : null;
        const appJob = await app.evaluate(
            `window.rclonegui.jobs.create({ ...${draft}, name: "앱 예약", source: ${js(osSrc)}, destination: ${js(osDst)}, excludes: [], ${appAuto} })`,
        );
        f_Check(
            "OS 예약: 작업 2개 저장",
            created.ok && appJob.ok,
            JSON.stringify(created).slice(0, 200),
        );
        const taskName = `\\rcloneGUI\\${jobId}`;
        const osStatusOf = (cond) =>
            `window.rclonegui.scheduler.osStatus().then((r) => r.ok && (${cond})(r.data.tasks.find((t) => t.jobId === ${js(jobId)}) ?? null))`;

        // AC-2: 편집기에서 예약 실행 방식을 Windows 작업 스케줄러로 저장
        await ui.clickJob("OS 예약");
        await ui.until(`document.querySelector("#job-title")?.textContent === "OS 예약"`);
        await ui.click("편집");
        const enabled = await ui.until(
            `document.querySelector("#job-auto-backend option[value=os]")?.disabled === false`,
        );
        f_Check(
            "OS 예약: 편집기 선택지 활성(이유 문구 없음)",
            enabled && !(await ui.text()).includes("Windows 작업 스케줄러 예약:"),
        );
        await ui.fill("#job-auto-backend", "os");
        const hint = await ui.until(`document.querySelector("#job-auto-encrypted-hint") !== null`);
        f_Check("OS 예약: 암호화 rclone.conf 안내 표시", hint);
        await ui.click("저장");
        const registered = await ui.untilAsync(
            osStatusOf("(t) => t !== null && t.registered && t.error === null"),
            30_000,
        );
        f_Check("OS 예약: 저장하면 등록(osStatus registered)", registered);
        f_Check(
            "OS 예약: 목록·작업 화면에 ‘Windows 예약’ 배지, 미등록 배지 없음",
            await ui.until(
                `document.body.innerText.includes("Windows 예약") && !document.body.innerText.includes("OS 예약 미등록")`,
            ),
        );
        const q = await f_Schtasks(["/Query", "/TN", taskName, "/XML"]);
        const x = q.text;
        const asciiExe = /^[\x20-\x7e]+$/.test(EXE);
        const firstStart = Date.parse(/<StartBoundary>([^<]+)<\/StartBoundary>/.exec(x)?.[1] ?? "");
        f_Check(
            "OS 예약 XML: --run-job <id>·StartWhenAvailable·배터리 false·IgnoreNew·PT13H·RestartOnFailure 없음·매일·약 24시간 뒤 시작",
            q.code === 0 &&
                x.includes("<ScheduleByDay>") &&
                firstStart > Date.now() + 23 * 3_600_000 &&
                x.includes(`--run-job ${jobId}`) &&
                x.includes("<StartWhenAvailable>true</StartWhenAvailable>") &&
                x.includes("<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>") &&
                x.includes("<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>") &&
                x.includes("<MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>") &&
                x.includes("<ExecutionTimeLimit>PT13H</ExecutionTimeLimit>") &&
                !x.includes("RestartOnFailure") &&
                (!asciiExe || x.toLowerCase().includes(`<command>${EXE.toLowerCase()}</command>`)),
            `exit=${q.code}`,
        );

        // AC-6: 앱 예약으로 바꾸면 OS 예약을 지운다 (저장하면 모달이 닫히므로 다시 연다)
        await ui.click("편집");
        await ui.until(`document.querySelector("#job-auto-backend")`);
        await ui.fill("#job-auto-backend", "app");
        await ui.click("저장");
        const removed = await ui.untilAsync(osStatusOf("(t) => t === null"), 30_000);
        const gone = await f_Schtasks(["/Query", "/TN", taskName]);
        f_Check(
            "OS 예약: 앱 예약으로 바꾸면 작업 스케줄러에서 삭제",
            removed && gone.code !== 0,
            `exit=${gone.code}`,
        );

        // 다시 매일 OS 예약으로 바꾼다(API 저장 경로, 다음 발화 약 24시간 뒤)
        const upd = await app.evaluate(
            `window.rclonegui.jobs.update(${js(jobId)}, { ${daily("os")} })`,
        );
        const again = await ui.untilAsync(osStatusOf("(t) => t !== null && t.registered"), 30_000);
        const q2 = await f_Schtasks(["/Query", "/TN", taskName, "/XML"]);
        const sb = /<StartBoundary>([^<]+)<\/StartBoundary>/.exec(q2.text)?.[1] ?? "";
        const startMs = Date.parse(sb);
        safeToKeep = upd.ok && again && q2.code === 0 && startMs > Date.now() + 23 * 3_600_000;
        f_Check(
            "OS 예약: 매일 예약 다시 등록, StartBoundary가 미래(약 24시간 뒤)",
            safeToKeep && q2.text.includes("<ScheduleByDay>"),
            `start=${sb}`,
        );
        osErrors.push(...app.consoleErrors);
        await f_Close(app);
        app = null;

        // AC-3·AC-5: 앱이 꺼진 상태에서 설치 exe를 --run-job으로 직접 실행(임시 userData를 env로 준다)
        const r1 = await f_RunHeadless(osUserData, ["--run-job", jobId]);
        const log1 = readLog();
        const runId = new RegExp(
            `자동 실행 시작: run=(\\S+) job=${jobId} [^\\n]*trigger=os-scheduler`,
        ).exec(log1)?.[1];
        const rec = f_ReadRunRecord(osUserData, runId);
        f_Check(
            "헤드리스 --run-job: 창 없음·종료 코드 0·mode=headless·이력 trigger os-scheduler 성공·대상 반영",
            r1.code === 0 &&
                !r1.shown &&
                log1.includes("mode=headless") &&
                rec?.trigger === "os-scheduler" &&
                (rec?.status === "success" || rec?.status === "noop") &&
                existsSync(join(osDst, "os.txt")),
            `code=${r1.code} shown=${r1.shown} status=${rec?.status} trigger=${rec?.trigger}`,
        );
        const r2 = await f_RunHeadless(osUserData, ["--run-job", "not-a-uuid"]);
        f_Check(
            "헤드리스 --run-job 잘못된 값 → 종료 코드 2·창 없음",
            r2.code === 2 && !r2.shown,
            `code=${r2.code}`,
        );
        const r3 = await f_RunHeadless(osUserData, ["--run-job", appJob.data.id]);
        f_Check(
            "헤드리스 --run-job 앱 예약 작업 → 종료 코드 2·차단 기록(SCHEDULE_SKIPPED)",
            r3.code === 2 &&
                readLog().includes(`OS 예약 차단: job=${appJob.data.id} code=SCHEDULE_SKIPPED`),
            `code=${r3.code}`,
        );

        // AC-4: 앱이 켜져 있으면 두 번째 프로세스는 넘기고 0으로 끝나고, 첫 프로세스가 실행한다(창은 그대로)
        app = await f_Launch(osUserData, { env: osEnv });
        const doneRe = new RegExp(`OS 예약 처리 끝: job=${jobId} exit=0`, "g");
        const before = (readLog().match(doneRe) ?? []).length;
        const started = Date.now();
        const r4 = await f_RunHeadless(osUserData, ["--run-job", jobId], 30_000);
        const handMs = Date.now() - started;
        let ran = false;
        for (let i = 0; i < 120 && !ran; i += 1) {
            ran = (readLog().match(doneRe) ?? []).length > before;
            if (!ran) await f_Sleep(500);
        }
        f_Check(
            "앱 실행 중 --run-job → 두 번째 프로세스 0으로 곧 끝남, 첫 프로세스가 실행",
            r4.code === 0 && handMs < 15_000 && ran && (await f_PidAlive(app.child.pid)),
            `code=${r4.code} ms=${handMs} ran=${ran}`,
        );
        osErrors.push(...app.consoleErrors);
        f_Check("OS 예약 회차 콘솔 오류 0건", osErrors.length === 0, osErrors.join(" | "));
        await f_Close(app);
        app = null;
        if (safeToKeep)
            console.log("OS 예약 하나(매일, 약 24시간 뒤)를 남김: 제거 프로그램이 지워야 한다");
    } finally {
        if (app) await f_Close(app).catch(() => undefined);
        // 남겨도 안전한 매일 예약이 아니면(중간 실패) 이 회차가 만든 예약을 지운다
        if (jobId && !safeToKeep) {
            await f_Schtasks(["/Delete", "/TN", `\\rcloneGUI\\${jobId}`, "/F"]);
        }
        rmSync(osUserData, { recursive: true, force: true });
    }
}

for (const r of results)
    console.log(
        `${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail && !r.ok ? `  — ${r.detail}` : ""}`,
    );
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed}건 실패` : `\n전체 ${results.length}건 통과`);
process.exit(failed ? 1 : 0);
