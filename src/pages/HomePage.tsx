/**
 * 첫 화면(앱 셸). 앱 정보·시작 알림·설정·작업 목록을 불러오고 rclone을 감지한 뒤
 * 상단 막대 + 작업 목록 + 작업 화면을 조립하고, 작업 편집·설정·자동 실행 기록은 그 위에 모달로 띄운다.
 * 작업 선택은 선택만 하고, 편집 모달은 작업 화면의 편집 버튼이나 목록의 `+ 새 작업`이 연다.
 * 목록이 바뀌면 편집기에 알린다.
 * 스케줄러 상태·이력 갱신(run:event finished)·main 알림(app:notify → 토스트)을 구독한다.
 *
 * @author dev-Joy 2026-10-28
 */

// ========== External imports ==========
import { useEffect, useState } from "react";

// ========== Internal imports ==========
import ZBCButton from "@/components/ZBCButton";
import ZBCNotice from "@/components/ZBCNotice";
import ZBCToast from "@/components/ZBCToast";
import { errorText, getApi, unwrap } from "@/lib/api";
import type { itfAppInfo, itfAppNotice } from "@/shared/ipc-contract";
import { useCompareStore } from "@/stores/compare-store";
import { useGroupsStore } from "@/stores/groups-store";
import { useHistoryStore } from "@/stores/history-store";
import { useJobEditorStore } from "@/stores/job-editor-store";
import { useJobsStore } from "@/stores/jobs-store";
import { useRcloneEnvStore } from "@/stores/rclone-env-store";
import { useRunStore } from "@/stores/run-store";
import { useSchedulerStore } from "@/stores/scheduler-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useToastStore } from "@/stores/toast-store";
import { useUiStore } from "@/stores/ui-store";
import AppLayout from "./AppLayout";
import AutoHistoryModal from "./AutoHistoryModal";
import DiscardChangesModal from "./DiscardChangesModal";
import JobEditor from "./JobEditor";
import JobSidebar from "./JobSidebar";
import JobWorkspace from "./JobWorkspace";
import OnboardingBanner from "./OnboardingBanner";
import SettingsPage from "./SettingsPage";
import TopBar from "./TopBar";
import styles from "./HomePage.module.css";

// ========== Props & Types ==========
export interface itfHomePageProps {
    title?: string;
}

const propsDefault = {
    title: "rcloneGUI",
} satisfies Partial<itfHomePageProps>;

export default function HomePage(props: itfHomePageProps) {
    const { title = propsDefault.title } = props;

    // ========== hook & state 변수 선언 ==========
    const [info, setInfo] = useState<itfAppInfo | null>(null);
    const [notices, setNotices] = useState<itfAppNotice[]>([]);
    const jobs = useJobsStore((s) => s.jobs);
    const jobsLoading = useJobsStore((s) => s.loading);
    const selectedJobId = useJobsStore((s) => s.selectedJobId);
    const loadJobs = useJobsStore((s) => s.load);
    const subscribeJobs = useJobsStore((s) => s.subscribe);
    const loadGroups = useGroupsStore((s) => s.load);
    const subscribeGroups = useGroupsStore((s) => s.subscribe);
    const settings = useSettingsStore((s) => s.settings);
    const loadSettings = useSettingsStore((s) => s.load);
    const toasts = useToastStore((s) => s.toasts);
    const pushToast = useToastStore((s) => s.push);
    const dismissToast = useToastStore((s) => s.dismiss);
    const detectRclone = useRcloneEnvStore((s) => s.detect);
    const openNew = useJobEditorStore((s) => s.openNew);
    const editor = useUiStore((s) => s.editor);
    const settingsOpen = useUiStore((s) => s.settingsOpen);
    const autoHistoryOpen = useUiStore((s) => s.autoHistoryOpen);
    const subscribeCompare = useCompareStore((s) => s.subscribe);
    const showCompare = useCompareStore((s) => s.show);
    const subscribeRun = useRunStore((s) => s.subscribe);
    const subscribeHistory = useHistoryStore((s) => s.subscribe);
    const subscribeScheduler = useSchedulerStore((s) => s.subscribe);

    // ========== Effect (부수 효과) ==========
    useEffect(() => {
        const api = getApi();
        unwrap(api.app.getInfo())
            .then(setInfo)
            .catch((e: unknown) => pushToast("error", errorText(e)));
        unwrap(api.app.getNotices())
            .then(setNotices)
            .catch((e: unknown) => pushToast("error", errorText(e)));
        void loadSettings();
        void loadJobs();
        void loadGroups();
        const offJobs = subscribeJobs();
        const offGroups = subscribeGroups();
        return () => {
            offJobs();
            offGroups();
        };
    }, [loadGroups, loadJobs, loadSettings, pushToast, subscribeGroups, subscribeJobs]);

    // 비교 진행 이벤트 구독(진행 중인 비교는 getActive로 복구)
    useEffect(() => subscribeCompare(), [subscribeCompare]);

    // 실행 이벤트 구독(진행 중인 실행은 getActive로 복구)
    useEffect(() => subscribeRun(), [subscribeRun]);

    // 실행이 끝나면 이력을 다시 받는다
    useEffect(() => subscribeHistory(), [subscribeHistory]);

    // 스케줄러 상태(일시정지·다음 자동 실행) 구독
    useEffect(() => subscribeScheduler(), [subscribeScheduler]);

    // main 알림(자동 실행 결과 등, 창이 보일 때)을 토스트로
    useEffect(() => getApi().events.onAppNotify((n) => pushToast(n.level, n.message)), [pushToast]);

    // 선택한 작업의 마지막 비교 결과를 main에서 받는다(화면에는 작업 1개 결과만 둔다)
    useEffect(() => {
        void showCompare(selectedJobId);
    }, [selectedJobId, showCompare]);

    // rclone 감지는 화면이 뜬 뒤 비동기로 한다(main 시작을 늦추지 않음)
    useEffect(() => {
        void detectRclone();
    }, [detectRclone]);

    useEffect(() => {
        const theme = settings?.ui.theme ?? "system";
        if (theme === "system") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = theme;
    }, [settings?.ui.theme]);

    // 목록이 바뀌면 편집기에 알린다(외부 변경·삭제)
    useEffect(() => {
        useJobEditorStore.getState().syncFromJobs(jobs);
    }, [jobs]);

    // 작업 편집·설정 모달은 동시에 열지 않는다(설정이 열리면 편집 모달을 닫는다).
    // 화면에서는 서로의 backdrop에 가려 도달하지 않지만, 상태가 겹치지 않게 여기서 한 번 더 맞춘다.
    useEffect(() => {
        if (!settingsOpen) return;
        useUiStore.getState().closeEditor();
    }, [settingsOpen]);

    // ========== 이벤트 핸들러 및 내부 함수 ==========
    const h_New = () => {
        if (!settings) return;
        openNew(settings);
    };

    let content;
    if (selectedJobId !== null) content = <JobWorkspace />;
    else {
        content = (
            <div className={styles.empty}>
                <p>
                    {jobsLoading
                        ? "작업 목록을 불러오는 중…"
                        : "아직 저장된 작업이 없습니다. 원본·대상 폴더를 정해 첫 작업을 만드세요."}
                </p>
                <ZBCButton variant="primary" onClick={h_New} disabled={!settings}>
                    새 작업 만들기
                </ZBCButton>
            </div>
        );
    }

    return (
        <div className={styles.HomePage}>
            <AppLayout topBar={<TopBar title={title} />} sidebar={<JobSidebar />}>
                <div className={styles.banner}>
                    {notices.map((n, i) => (
                        <ZBCNotice
                            key={i}
                            as="p"
                            tone={n.level === "error" ? "danger" : "warning"}
                            data-level={n.level}
                            role="alert"
                        >
                            {n.message}
                        </ZBCNotice>
                    ))}
                    <OnboardingBanner />
                </div>
                {content}
            </AppLayout>
            {editor !== null && <JobEditor />}
            {settingsOpen && <SettingsPage info={info} />}
            {autoHistoryOpen && <AutoHistoryModal />}
            <DiscardChangesModal />
            <ZBCToast toasts={toasts} onDismiss={dismissToast} />
        </div>
    );
}
