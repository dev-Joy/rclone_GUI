/**
 * remote 이름 변경 확인 창 (INT-20261228-131814 FR-12·15).
 * 새 이름을 입력받고 함께 바뀔 작업·북마크, 바뀌지 않는 참조, 새 이름을 이미 가리키는 끊긴 참조를 보여 준다.
 * 끊긴 참조가 있으면 따로 체크해야 바꿀 수 있고, 새 이름이나 목록이 바뀌면 체크가 풀린다.
 * 진행 중에는 닫을 수 없다. 실패 문구는 할 일까지 담으므로 창 안에 그대로 보인다.
 *
 * @author dev-Joy 2026-12-28
 */

// ========== External imports ==========
import { useEffect, useRef, useState } from "react";

// ========== Internal imports ==========
import ZBCButton from "@/components/ZBCButton";
import ZBCCheckbox from "@/components/ZBCCheckbox";
import ZBCField from "@/components/ZBCField";
import ZBCInput from "@/components/ZBCInput";
import ZBCModal from "@/components/ZBCModal";
import ZBCNotice from "@/components/ZBCNotice";
import {
    danglingRefFor,
    isFinalRenameError,
    renameCountText,
    renameNameIssue,
    toRenameInput,
} from "@/lib/remote-rename-view";
import type { typAppErrorPayload } from "@/shared/schemas/common";
import type { typRemoteConfigRenameInput } from "@/shared/schemas/remote-config";
import type {
    itfRemoteRenamePreview,
    itfRemoteUsageBookmark,
    itfRemoteUsageJob,
} from "@/shared/types/remote-config";
import styles from "./RemoteRenameModal.module.css";

// ========== Props & Types ==========
export interface itfRemoteRenameModalProps {
    open: boolean;
    /** 지금 이름 */
    name: string;
    /** 이미 있는 remote 이름(중복 검사) */
    existingNames: readonly string[];
    /** 아직 못 읽었으면 null */
    preview: itfRemoteRenamePreview | null;
    /** 미리 보기·이름 변경 실패 */
    error: typAppErrorPayload | null;
    /** 미리 보기를 읽지 못했는지. 읽기만 했으므로 오류 종류와 관계없이 다시 시도할 수 있다 */
    previewFailed: boolean;
    busy: boolean;
    onClose: () => void;
    onRetryPreview: () => void;
    onConfirm: (input: typRemoteConfigRenameInput) => void;
}

// ========== 내부 함수 ==========
/** 작업(예약 표시)·북마크 이름 목록 */
function f_RefList(
    label: string,
    jobs: readonly itfRemoteUsageJob[],
    bookmarks: readonly itfRemoteUsageBookmark[],
) {
    return (
        <ul className={styles.list} aria-label={label}>
            {jobs.map((j) => (
                <li key={j.id}>
                    <span className={styles.kind}>작업</span>
                    <span className={styles.refName}>{j.name}</span>
                    {j.autoSync !== "off" && (
                        <span className={styles.badge}>
                            {j.autoSync === "os" ? "Windows 예약" : "앱 예약"}
                        </span>
                    )}
                </li>
            ))}
            {bookmarks.map((b) => (
                <li key={b.id}>
                    <span className={styles.kind}>북마크</span>
                    <span className={styles.refName}>{b.alias}</span>
                </li>
            ))}
        </ul>
    );
}

export default function RemoteRenameModal(props: itfRemoteRenameModalProps) {
    const { open, name, existingNames, preview, error, previewFailed, busy } = props;
    const { onClose, onRetryPreview, onConfirm } = props;

    // ========== hook & state 변수 선언 ==========
    const [newName, setNewName] = useState("");
    /** 끊긴 참조에 동의한 미리 보기. 목록을 다시 읽으면 같은 값이 아니므로 체크가 풀린다 */
    const [agreedPreview, setAgreedPreview] = useState<itfRemoteRenamePreview | null>(null);
    const statusRef = useRef<HTMLDivElement>(null);

    // ========== Effect (부수 효과) ==========
    // 진행 중 Esc를 거듭 누르면 브라우저가 취소를 무시하고 dialog를 닫으므로 키 입력 단계에서 막는다
    useEffect(() => {
        if (!busy) return;
        const h_Key = (e: KeyboardEvent) => {
            if (e.key === "Escape") e.preventDefault();
        };
        window.addEventListener("keydown", h_Key, true);
        return () => window.removeEventListener("keydown", h_Key, true);
    }, [busy]);
    // 목록이 길어 아래로 스크롤했어도 진행 안내·오류가 보이게 한다
    useEffect(() => {
        if (busy || error) statusRef.current?.scrollIntoView({ block: "nearest" });
    }, [busy, error]);

    // ========== 내부 변수 (_V) ==========
    const finalError = error !== null && !previewFailed && isFinalRenameError(error.code);
    // 진행 중에는 다시 불러온 목록에 새 이름이 이미 있으므로 중복으로 보지 않는다
    const issue = busy || finalError ? null : renameNameIssue(name, newName, existingNames);
    const nameOk = newName !== "" && issue === null;
    const dangling = preview && nameOk && !finalError ? danglingRefFor(preview, newName) : null;
    const danglingText = dangling
        ? renameCountText(dangling.jobs.length, dangling.bookmarks.length)
        : null;
    const agreed = preview !== null && agreedPreview === preview;
    const countText = preview
        ? renameCountText(preview.jobs.length, preview.bookmarks.length)
        : null;
    const canSubmit =
        !busy && !finalError && preview !== null && nameOk && (dangling === null || agreed);

    // ========== 이벤트 핸들러 및 내부 함수 ==========
    const h_Name = (value: string) => {
        setNewName(value);
        setAgreedPreview(null);
    };
    const h_Agree = (checked: boolean) => setAgreedPreview(checked ? preview : null);
    const h_Confirm = () => {
        if (canSubmit && preview) onConfirm(toRenameInput(name, newName, preview));
    };

    return (
        <ZBCModal
            open={open}
            title="리모트 이름 변경"
            closeOnBackdrop={false}
            onClose={busy ? () => undefined : onClose}
            footer={
                <>
                    <ZBCButton onClick={onClose} disabled={busy}>
                        {finalError ? "닫기" : "취소"}
                    </ZBCButton>
                    {!finalError && (
                        <ZBCButton
                            id="remote-rename-confirm"
                            variant="primary"
                            onClick={h_Confirm}
                            disabled={!canSubmit}
                        >
                            {busy
                                ? "이름 바꾸는 중…"
                                : countText
                                  ? `이름 바꾸고 ${countText} 고치기`
                                  : "이름 바꾸기"}
                        </ZBCButton>
                    )}
                </>
            }
        >
            <div className={styles.RemoteRenameModal}>
                <div ref={statusRef} className={styles.status}>
                    {busy && (
                        <ZBCNotice as="output" tone="warning">
                            이름을 바꾸는 중입니다. 끝날 때까지 앱을 끄거나 rclone을 강제로 끝내지
                            마세요. rclone 설정을 저장하는 중에 끝나면 설정 파일이 없어질 수
                            있습니다.
                        </ZBCNotice>
                    )}
                    {!busy && error && (
                        <ZBCNotice as="p" tone="danger" role="alert">
                            {error.message}
                        </ZBCNotice>
                    )}
                    {!busy && previewFailed && (
                        <ZBCButton id="remote-rename-retry" small onClick={onRetryPreview}>
                            목록 다시 불러오기
                        </ZBCButton>
                    )}
                </div>
                {!finalError && (
                    <p>
                        rclone 설정에서 <code>{name}:</code>의 이름을 바꾸고, 이 이름을 쓰는
                        작업·북마크도 새 이름으로 고칩니다. 비밀 값은 다시 입력하지 않습니다.
                    </p>
                )}
                <ZBCField
                    label="새 이름"
                    htmlFor="remote-rename-name"
                    error={issue}
                    hint="영문·숫자·_ - . + @, 두 글자 이상. 숫자로만 된 이름은 쓸 수 없습니다."
                    required
                >
                    <ZBCInput
                        id="remote-rename-name"
                        name="remoteRenameName"
                        value={newName}
                        onChange={h_Name}
                        invalid={issue !== null}
                        disabled={busy || finalError}
                        describedBy="remote-rename-name-desc"
                    />
                </ZBCField>
                {dangling && (
                    <div className={styles.consent}>
                        <p>
                            지금 없는 리모트 <code>{newName}:</code>를 이미 가리키는 {danglingText}
                            가 있습니다. 이름을 바꾸면 아래 항목이 이 리모트에 연결되고, 예약이 켜져
                            있으면 자동으로 실행될 수 있습니다.
                        </p>
                        {f_RefList(
                            "이 리모트에 새로 연결될 항목",
                            dangling.jobs,
                            dangling.bookmarks,
                        )}
                        <ZBCCheckbox
                            id="remote-rename-agree"
                            checked={agreed}
                            onChange={h_Agree}
                            disabled={busy}
                            label={`위 ${danglingText}가 이 리모트에 연결되는 것을 확인했습니다.`}
                        />
                    </div>
                )}
                {preview === null && !error && <p>이 리모트를 쓰는 작업과 북마크를 확인하는 중…</p>}
                {preview && !finalError && (
                    <>
                        {countText ? (
                            <>
                                <p className={styles.subtitle}>새 이름으로 고칠 {countText}</p>
                                {f_RefList(
                                    "새 이름으로 고칠 항목",
                                    preview.jobs,
                                    preview.bookmarks,
                                )}
                            </>
                        ) : (
                            <p>이 이름을 쓰는 작업·북마크가 없어 rclone 설정만 바뀝니다.</p>
                        )}
                        <ul className={styles.notes}>
                            {preview.caseMismatchCount > 0 && (
                                <li>
                                    대소문자만 다른 이름을 쓰는 작업·북마크{" "}
                                    {preview.caseMismatchCount}개는 바꾸지 않습니다.
                                </li>
                            )}
                            {preview.otherConfigJobs > 0 && (
                                <li>
                                    rclone.conf를 따로 지정한 작업 {preview.otherConfigJobs}개는
                                    바꾸지 않습니다. 따로 지정한 conf가 기본 conf와 같은 파일이면 그
                                    작업은 지금 이름을 계속 가리켜 끊길 수 있습니다.
                                </li>
                            )}
                            {preview.wrappingRemotes.length > 0 && (
                                <li>
                                    다른 리모트를 가리키는 종류의 리모트:{" "}
                                    {preview.wrappingRemotes
                                        .map((r) => `${r.name}(${r.type})`)
                                        .join(", ")}
                                    . 지금 이름을 쓰고 있다면 직접 고쳐야 합니다. 새 이름을 이미
                                    가리키고 있었다면 이번 변경으로 이 저장소에 연결되고, 그
                                    리모트를 쓰는 작업도 예약을 포함해 실행될 수 있습니다.
                                </li>
                            )}
                            {preview.wrappingUnknown && (
                                <li>
                                    종류를 읽지 못한 리모트가 있습니다. 그 리모트가 지금 이름을 쓰고
                                    있다면 직접 고쳐야 합니다. 새 이름을 이미 가리키고 있었다면 이번
                                    변경으로 이 저장소에 연결되고, 그 리모트를 쓰는 작업도 예약을
                                    포함해 실행될 수 있습니다.
                                </li>
                            )}
                            <li>
                                rclone 설정 암호를 명령(RCLONE_PASSWORD_COMMAND)으로 넣는다면 터미널
                                창이 잠깐 보일 수 있습니다.
                            </li>
                        </ul>
                    </>
                )}
            </div>
        </ZBCModal>
    );
}
