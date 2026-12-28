/**
 * IPC 채널과 타입의 단일 정의 (AGENTS.md §4.6, MVP_SPEC §12).
 * preload 번들에 들어가므로 런타임 import는 두지 않는다(타입만 import).
 * 채널은 기능이 구현될 때 추가한다.
 *
 * @author dev-Joy 2026-10-28
 */

// ========== Internal imports ==========
import type { typPathKind } from "@/shared/path-utils";
import type { typApiResult, typAppErrorPayload } from "@/shared/schemas/common";
import type {
    itfExcludePatternUsage,
    typExcludeDeleteInput,
    typExcludePattern,
    typExcludeUpdateInput,
} from "@/shared/schemas/excludes";
import type { typHistoryListInput } from "@/shared/schemas/history";
import type { itfGroup, typGroupSaveInput } from "@/shared/schemas/group";
import type { typJob, typJobDraft, typJobPatch } from "@/shared/schemas/job";
import type {
    typRemoteConfigAnswerInput,
    typRemoteConfigCreateInput,
    typRemoteConfigDeleteInput,
    typRemoteConfigNameInput,
    typRemoteConfigRenameInput,
    typRemoteConfigUpdateInput,
} from "@/shared/schemas/remote-config";
import type { typRunRecord, typStartRunInput } from "@/shared/schemas/run";
import type {
    typListDirInput,
    typRemoteCreateInput,
    typRemoteFeaturesInput,
    typRemoteIdInput,
    typRemoteUpdateInput,
} from "@/shared/schemas/remotes";
import type { typSettings, typSettingsPatch } from "@/shared/schemas/settings";
import type { typPickDirectoryInput, typPickFileInput } from "@/shared/schemas/system";
import type {
    itfCompareActive,
    itfCompareProgress,
    itfCompareResult,
} from "@/shared/types/compare";
import type { itfRunLogView } from "@/shared/types/history";
import type { itfFileDiffData } from "@/shared/types/file-diff";
import type {
    itfRemoteAuthAnswerResult,
    itfRemoteAuthProgress,
    itfRemoteConfigView,
    itfRemoteDeleteResult,
    itfRemoteProvider,
    itfRemoteRenamePreview,
    itfRemoteRenameResult,
    itfRemoteUsage,
} from "@/shared/types/remote-config";
import type { itfDirListing, itfRemoteBookmark, itfRemoteFeatures } from "@/shared/types/remotes";
import type { itfRunSnapshot, typRunEvent } from "@/shared/types/run";
import type {
    itfAppNotify,
    itfOsScheduleStatus,
    itfSchedulerState,
} from "@/shared/types/scheduler";

export const IPC_CHANNELS = {
    appGetInfo: "app:getInfo",
    appGetNotices: "app:getNotices",
    appOpenLogsFolder: "app:openLogsFolder",
    appCopyText: "app:copyText",
    settingsGet: "settings:get",
    settingsUpdate: "settings:update",
    jobsList: "jobs:list",
    jobsCreate: "jobs:create",
    jobsUpdate: "jobs:update",
    jobsDelete: "jobs:delete",
    jobsDuplicate: "jobs:duplicate",
    jobsSetGroup: "jobs:setGroup",
    groupsList: "groups:list",
    groupsSave: "groups:save",
    groupsDelete: "groups:delete",
    excludesList: "excludes:list",
    excludesCreate: "excludes:create",
    excludesUpdate: "excludes:update",
    excludesDelete: "excludes:delete",
    remotesList: "remotes:list",
    remotesCreate: "remotes:create",
    remotesUpdate: "remotes:update",
    remotesDelete: "remotes:delete",
    remotesTest: "remotes:test",
    remotesFeatures: "remotes:features",
    remoteConfigProviders: "remoteConfig:providers",
    remoteConfigGet: "remoteConfig:get",
    remoteConfigUsage: "remoteConfig:usage",
    remoteConfigCreate: "remoteConfig:create",
    remoteConfigUpdate: "remoteConfig:update",
    remoteConfigDelete: "remoteConfig:delete",
    remoteConfigRenamePreview: "remoteConfig:renamePreview",
    remoteConfigRename: "remoteConfig:rename",
    remoteConfigReconnect: "remoteConfig:reconnect",
    remoteConfigAnswer: "remoteConfig:answer",
    remoteConfigAuthCancel: "remoteConfig:authCancel",
    compareRun: "compare:run",
    compareCancel: "compare:cancel",
    compareGet: "compare:get",
    compareGetActive: "compare:getActive",
    compareFileDiff: "compare:fileDiff",
    runStart: "run:start",
    runCancel: "run:cancel",
    runGetActive: "run:getActive",
    runCommand: "run:command",
    historyList: "history:list",
    historyGet: "history:get",
    historyReadLog: "history:readLog",
    historyClear: "history:clear",
    schedulerGetState: "scheduler:getState",
    schedulerSetPaused: "scheduler:setPaused",
    schedulerOsStatus: "scheduler:osStatus",
    rcloneDetect: "rclone:detect",
    rcloneListRemotes: "rclone:listRemotes",
    rcloneListDir: "rclone:listDir",
    rcloneTestPath: "rclone:testPath",
    wslListDistros: "wsl:listDistros",
    dialogPickDirectory: "dialog:pickDirectory",
    dialogPickFile: "dialog:pickFile",
    systemOpenExternal: "system:openExternal",
} as const;

export const IPC_EVENTS = {
    jobsChanged: "jobs:changed",
    groupsChanged: "groups:changed",
    compareProgress: "compare:progress",
    runEvent: "run:event",
    schedulerState: "scheduler:state",
    schedulerOsStatus: "scheduler:osStatusChanged",
    appNotify: "app:notify",
    remoteConfigAuthProgress: "remoteConfig:authProgress",
} as const;

export type typIpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export interface itfAppInfo {
    appVersion: string;
    electron: string;
    node: string;
    chrome: string;
    platform: string;
    userDataPath: string;
    logsPath: string;
    /** 설치본인지(개발 실행이면 false: 로그인 시 시작을 바꿀 수 없다) */
    isPackaged: boolean;
}

/** 시작 시 저장 파일 복구 등 사용자에게 알려야 할 일 */
export interface itfAppNotice {
    level: "warning" | "error";
    message: string;
}

export type typBinarySource = "manual" | "path" | "common";
export type typConfigSource = "manual" | "env" | "auto" | "none";

/** 이 환경에서 앱이 remote 이름을 바꿀 수 있는지(Windows, 실측한 rclone 정식 버전만) */
export interface itfRemoteRenameSupport {
    supported: boolean;
    /** supported가 false일 때 화면에 보일 이유 */
    reason: string | null;
}

/**
 * rclone:detect 결과. 감지 실패도 오류 envelope가 아니라 problem으로 돌려준다(화면이 온보딩을 그림).
 */
export interface itfRcloneEnvironment {
    binaryPath: string | null;
    binarySource: typBinarySource | null;
    /** "1.75.1" (접미사 포함 원문은 versionText) */
    version: string | null;
    /** "v1.75.1", "v1.66.0-beta.7" 등 첫 줄 원문 */
    versionText: string | null;
    os: string | null;
    arch: string | null;
    /** 이후 rclone 호출에 --config로 넘길 경로(파일이 있을 때만) */
    configPath: string | null;
    configExists: boolean;
    configSource: typConfigSource;
    /** 끝의 ":"를 뗀 이름, 정렬 */
    remotes: string[];
    /** remote 이름 → rclone 종류(local·crypt 등). 읽지 못하면 {} */
    remoteTypes: Record<string, string>;
    /** RCLONE_NOT_FOUND | RCLONE_NOT_EXECUTABLE | RCLONE_VERSION_UNSUPPORTED | CONFIG_NOT_FOUND | null */
    problem: typAppErrorPayload | null;
    remoteRename: itfRemoteRenameSupport;
    warnings: string[];
    /** ISO */
    detectedAt: string;
}

/** rclone:testPath 결과 */
export interface itfPathProbe {
    kind: typPathKind;
    displayPath: string;
    normalizedPath: string;
    exists: boolean;
    isDirectory: boolean;
    /** local/unc만. remote는 null */
    readable: boolean | null;
    /** 루트는 확인만 하고 작업 경로로는 쓰지 못한다(경고) */
    isRoot: boolean;
    message: string;
    warnings: string[];
}

export interface itfWslDistros {
    distros: string[];
}

export interface itfJobsChangedEvent {
    jobs: typJob[];
}

export interface itfGroupsChangedEvent {
    groups: itfGroup[];
}

/** preload가 window.rclonegui로 노출하는 API */
export interface itfRcloneGuiApi {
    app: {
        getInfo(): Promise<typApiResult<itfAppInfo>>;
        getNotices(): Promise<typApiResult<itfAppNotice[]>>;
        openLogsFolder(): Promise<typApiResult<null>>;
        /** 클립보드에 글자만 복사한다(8KB 이하). 내용은 로그·파일에 남기지 않는다 */
        copyText(text: string): Promise<typApiResult<true>>;
    };
    settings: {
        get(): Promise<typApiResult<typSettings>>;
        update(patch: typSettingsPatch): Promise<typApiResult<typSettings>>;
    };
    jobs: {
        list(): Promise<typApiResult<typJob[]>>;
        create(draft: typJobDraft): Promise<typApiResult<typJob>>;
        update(id: string, patch: typJobPatch): Promise<typApiResult<typJob>>;
        remove(id: string): Promise<typApiResult<null>>;
        duplicate(id: string): Promise<typApiResult<typJob>>;
        /** 그룹 지정·해제. rev를 올리지 않으므로 비교 계획이 무효가 되지 않는다 */
        setGroup(jobId: string, groupId: string | null): Promise<typApiResult<typJob>>;
    };
    /** 작업 목록을 묶어 보는 그룹(FR-17). 실행에는 영향이 없다 */
    groups: {
        /** position 순 */
        list(): Promise<typApiResult<itfGroup[]>>;
        /** 같은 이름(대소문자 무시)은 VALIDATION */
        save(input: typGroupSaveInput): Promise<typApiResult<itfGroup>>;
        /** 속한 작업을 그룹 없음으로 옮긴 뒤 지운다 */
        remove(id: string): Promise<typApiResult<true>>;
    };
    excludes: {
        /** 공용 제외 패턴과 쓰는 작업(패턴 순) */
        list(): Promise<typApiResult<itfExcludePatternUsage[]>>;
        /** 같은 패턴이 이미 있으면 그 패턴을 돌려준다(created:false) */
        create(
            pattern: string,
        ): Promise<typApiResult<{ item: typExcludePattern; created: boolean }>>;
        /**
         * confirmedJobIds: 화면에 보여준 사용 작업. main의 지금 목록과 다르면 CONFIRM_REQUIRED,
         * 사용 작업이 비교·실행 중이면 BUSY. 사용 작업의 비교 결과를 버린다
         */
        update(input: typExcludeUpdateInput): Promise<typApiResult<typExcludePattern>>;
        /** 연결도 함께 지운다(jobs:changed). 확인·BUSY 규칙은 update와 같다 */
        remove(input: typExcludeDeleteInput): Promise<typApiResult<null>>;
    };
    remotes: {
        /** 별칭 순 */
        list(): Promise<typApiResult<itfRemoteBookmark[]>>;
        /** rclone.conf에 있는 remote만 저장한다. 별칭 중복은 VALIDATION */
        create(input: typRemoteCreateInput): Promise<typApiResult<itfRemoteBookmark>>;
        update(input: typRemoteUpdateInput): Promise<typApiResult<itfRemoteBookmark>>;
        remove(input: typRemoteIdInput): Promise<typApiResult<null>>;
        /** 기준 경로를 lsjson --max-depth 1로 확인한다(파일은 바꾸지 않음) */
        test(input: typRemoteIdInput): Promise<typApiResult<itfPathProbe>>;
        /** 대상 경로의 저장소 기능(빈 폴더 가능 여부). 로컬·UNC는 조회하지 않고 true, 실패는 null(오류 아님) */
        features(input: typRemoteFeaturesInput): Promise<typApiResult<itfRemoteFeatures>>;
    };
    /** rclone.conf의 remote 설정(추가·수정·삭제·재인증). 북마크(remotes:*)와 다른 기능이다 */
    remoteConfig: {
        /** rclone config providers 정의(앱 실행 동안 캐시) */
        providers(): Promise<typApiResult<itfRemoteProvider[]>>;
        /** 수정 화면용. 비밀 아닌 값과 "설정됨" 표시만 온다 */
        get(input: typRemoteConfigNameInput): Promise<typApiResult<itfRemoteConfigView>>;
        /** 작업·북마크 참조 수 */
        usage(input: typRemoteConfigNameInput): Promise<typApiResult<itfRemoteUsage>>;
        /** OAuth 종류는 진행 이벤트(remoteConfig:authProgress)로 결과를 알린다 */
        create(
            input: typRemoteConfigCreateInput,
        ): Promise<typApiResult<{ name: string; oauth: boolean }>>;
        update(
            input: typRemoteConfigUpdateInput,
        ): Promise<typApiResult<{ name: string; reauthSuggested: boolean }>>;
        /** 예약 켜진 참조 작업이 있는데 disableSchedules가 없으면 CONFIRM_REQUIRED */
        remove(input: typRemoteConfigDeleteInput): Promise<typApiResult<itfRemoteDeleteResult>>;
        /** 이름 변경 확인 창용. 바뀔 작업·북마크와 끊긴 참조(이름별)를 돌려준다. 파일은 바꾸지 않는다 */
        renamePreview(
            input: typRemoteConfigNameInput,
        ): Promise<typApiResult<itfRemoteRenamePreview>>;
        /**
         * remote 이름과 작업·북마크 참조를 함께 바꾼다. 확인한 id 목록이 지금과 다르면 CONFIRM_REQUIRED,
         * 비교·실행·탐색·인증 중이면 BUSY. 실패 문구(error.message)는 할 일까지 담으므로 그대로 보인다
         */
        rename(input: typRemoteConfigRenameInput): Promise<typApiResult<itfRemoteRenameResult>>;
        /** OAuth 재인증. 진행 이벤트로 결과를 알린다 */
        reconnect(input: typRemoteConfigNameInput): Promise<typApiResult<{ name: string }>>;
        /** 진행 중인 OAuth 질문에 답한다 */
        answer(input: typRemoteConfigAnswerInput): Promise<typApiResult<itfRemoteAuthAnswerResult>>;
        /** 진행 중인 OAuth를 취소한다. 없으면 아무것도 하지 않는다 */
        cancelAuth(): Promise<typApiResult<null>>;
    };
    compare: {
        /** 원본·대상 목록을 읽어 비교한다(파일은 바꾸지 않음). 다른 비교·실행 중이면 BUSY */
        run(jobId: string): Promise<typApiResult<itfCompareResult>>;
        /** 진행 중인 비교를 취소한다. 없으면 아무것도 하지 않는다 */
        cancel(jobId: string): Promise<typApiResult<null>>;
        /** 유효한 마지막 비교 결과(작업·설정이 바뀌었으면 null) */
        get(jobId: string): Promise<typApiResult<itfCompareResult | null>>;
        /** 앱 전역에서 진행 중인 비교 */
        getActive(): Promise<typApiResult<itfCompareActive | null>>;
        /**
         * 비교 결과 항목 하나의 원본·대상 내용을 읽는다(파일은 바꾸지 않음).
         * 캐시 결과가 없으면 PLAN_STALE, 항목이 없으면 NOT_FOUND, 같은·충돌 항목은 VALIDATION
         */
        fileDiff(jobId: string, path: string): Promise<typApiResult<itfFileDiffData>>;
    };
    run: {
        /**
         * 미리보기(dryRun:true) 또는 실제 실행을 시작하고 runId를 돌려준다(끝날 때까지 기다리지 않음).
         * 실제 실행은 비교의 planToken과 확인한 삭제 수(대량 삭제면 confirmLargeDeletes)가 필요하다.
         */
        start(input: typStartRunInput): Promise<typApiResult<{ runId: string }>>;
        /** 진행 중인 실행을 취소한다. 없으면 아무것도 하지 않는다 */
        cancel(runId: string): Promise<typApiResult<null>>;
        /** 앱 전역에서 진행 중인 실행(최근 로그 포함) */
        getActive(): Promise<typApiResult<itfRunSnapshot | null>>;
        /** 터미널에서 그대로 실행할 수 있는 비교·실행(복사 또는 동기화) 명령(표시용, 실행하지 않음) */
        command(jobId: string): Promise<typApiResult<{ compare: string; sync: string }>>;
    };
    history: {
        /** 실행 이력(최신순). jobId로 거르고 limit개까지
         *  offset: 앞에서 건너뛸 개수(페이지, 기본 0) */
        list(query?: typHistoryListInput): Promise<typApiResult<typRunRecord[]>>;
        /** 없으면 null */
        get(runId: string): Promise<typApiResult<typRunRecord | null>>;
        /** 실행 로그 파일 끝부분(기본 256KB, 최대 1MB). 이력에 없는 실행이면 NOT_FOUND */
        readLog(runId: string, tailBytes?: number): Promise<typApiResult<itfRunLogView>>;
        /** 이력을 모두 지운다(실행 중이면 BUSY). deleteLogs면 지운 이력의 로그 파일도 지운다 */
        clear(deleteLogs: boolean): Promise<typApiResult<{ removed: number; deletedLogs: number }>>;
    };
    scheduler: {
        getState(): Promise<typApiResult<itfSchedulerState>>;
        /** 자동 실행 일시정지·해제(진행 중 실행은 계속). 해제하면 지난 예약은 30초 뒤로 미룬다 */
        setPaused(paused: boolean): Promise<typApiResult<itfSchedulerState>>;
        /** Windows 작업 스케줄러 예약 사용 가능 여부와 작업별 등록 상태 */
        osStatus(): Promise<typApiResult<itfOsScheduleStatus>>;
    };
    rclone: {
        /** force면 캐시를 무시하고 다시 감지한다 */
        detect(force?: boolean): Promise<typApiResult<itfRcloneEnvironment>>;
        listRemotes(configPath?: string | null): Promise<typApiResult<string[]>>;
        /** remote 폴더 한 단계만 나열한다(--dirs-only). 다른 탐색·같은 remote 실행 중이면 BUSY */
        listDir(input: typListDirInput): Promise<typApiResult<itfDirListing>>;
        testPath(path: string, configPath?: string | null): Promise<typApiResult<itfPathProbe>>;
    };
    wsl: {
        listDistros(): Promise<typApiResult<itfWslDistros>>;
    };
    dialog: {
        /** 취소하면 null */
        pickDirectory(opts?: typPickDirectoryInput): Promise<typApiResult<string | null>>;
        pickFile(opts?: typPickFileInput): Promise<typApiResult<string | null>>;
    };
    system: {
        /** 허용 목록(https://rclone.org/)의 주소만 연다 */
        openExternal(url: string): Promise<typApiResult<null>>;
    };
    events: {
        onJobsChanged(cb: (e: itfJobsChangedEvent) => void): () => void;
        onGroupsChanged(cb: (e: itfGroupsChangedEvent) => void): () => void;
        onCompareProgress(cb: (e: itfCompareProgress) => void): () => void;
        onRunEvent(cb: (e: typRunEvent) => void): () => void;
        onSchedulerState(cb: (e: itfSchedulerState) => void): () => void;
        /** OS 예약 등록·삭제 결과가 바뀌었을 때 */
        onSchedulerOsStatus(cb: (e: itfOsScheduleStatus) => void): () => void;
        /** 창이 보일 때 main이 보내는 알림(자동 실행 결과 등) */
        onAppNotify(cb: (e: itfAppNotify) => void): () => void;
        /** remote 추가·재인증(OAuth) 진행 상태 */
        onRemoteConfigAuthProgress(cb: (e: itfRemoteAuthProgress) => void): () => void;
    };
}
