// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import { isSettingsEqual, settingsToPatch, validateSettingsDraft } from "@/lib/settings-form";
import { createDefaultSettings } from "@/shared/defaults";
import { zSettingsPatch } from "@/shared/schemas/settings";

describe("설정 폼 검증", () => {
    it("rclone·설정 파일 경로는 4096자까지", () => {
        const s = createDefaultSettings();
        s.configPath = `C:\\${"a".repeat(5000)}`;
        const r = validateSettingsDraft(s);
        expect(r.ok).toBe(false);
        expect(r.fieldErrors.configPath).toBe("경로는 4096자 이내로 입력하세요.");
        expect(r.fieldErrors.rclonePath).toBeUndefined();
    });

    it("기본 설정은 통과 (비교 결과 유효 시간 기본 30분)", () => {
        const s = createDefaultSettings();
        expect(s.safety.compareMaxAgeMinutes).toBe(30);
        expect(validateSettingsDraft(s)).toEqual({
            fieldErrors: {},
            ok: true,
        });
    });

    it("compareMaxAgeMinutes 경계값 1·1440 통과, 0·1441 거부", () => {
        for (const valid of [1, 1440]) {
            const s = createDefaultSettings();
            s.safety.compareMaxAgeMinutes = valid;
            expect(validateSettingsDraft(s).ok).toBe(true);
        }
        for (const invalid of [0, 1441]) {
            const s = createDefaultSettings();
            s.safety.compareMaxAgeMinutes = invalid;
            const r = validateSettingsDraft(s);
            expect(r.ok).toBe(false);
            expect(r.fieldErrors["safety.compareMaxAgeMinutes"]).toContain("1~1440");
        }
    });

    it("범위 밖 값은 필드 오류", () => {
        const s = createDefaultSettings();
        s.logs.historyLimit = 99;
        s.safety.deleteConfirmPercent = 101;
        s.safety.compareMaxAgeMinutes = 0;
        s.defaults.checkers = Number.NaN;
        const r = validateSettingsDraft(s);
        expect(r.ok).toBe(false);
        expect(r.fieldErrors["logs.historyLimit"]).toBe("100~5000 사이의 정수를 입력하세요.");
        expect(r.fieldErrors["safety.deleteConfirmPercent"]).toBe(
            "0~100 사이의 숫자를 입력하세요.",
        );
        expect(r.fieldErrors["safety.compareMaxAgeMinutes"]).toContain("1~1440");
        expect(r.fieldErrors["defaults.checkers"]).toBe("숫자를 입력하세요.");
    });

    it("제외 규칙 오류", () => {
        const s = createDefaultSettings();
        s.defaults.excludes = ["a", "x".repeat(513)];
        expect(validateSettingsDraft(s).fieldErrors["defaults.excludes"]).toBe(
            "2번째 줄: 제외 규칙 한 줄은 512자까지 쓸 수 있습니다.",
        );
    });
});

describe("settingsToPatch", () => {
    it("노출된 섹션만 담고 zSettingsPatch를 통과한다", () => {
        const patch = settingsToPatch(createDefaultSettings());
        expect(Object.keys(patch).toSorted()).toEqual([
            "compare",
            "defaults",
            "logs",
            "safety",
            "ui",
        ]);
        expect(patch.ui).toEqual({
            theme: "system",
            minimizeToTray: true,
            launchAtLogin: false,
            showJobStatusText: true,
        });
        expect(patch).not.toHaveProperty("scheduler");
        expect(patch).not.toHaveProperty("version");
        expect(() => zSettingsPatch.parse(patch)).not.toThrow();
    });

    it("isSettingsEqual은 노출된 값만 비교한다(일시정지는 제외, 트레이·로그인 시작은 포함)", () => {
        const a = createDefaultSettings();
        const b = createDefaultSettings();
        b.scheduler.paused = true;
        expect(isSettingsEqual(a, b)).toBe(true);
        b.ui.minimizeToTray = false;
        expect(isSettingsEqual(a, b)).toBe(false);
        b.ui.minimizeToTray = true;
        b.ui.launchAtLogin = true;
        expect(isSettingsEqual(a, b)).toBe(false);
        b.ui.launchAtLogin = false;
        b.ui.theme = "dark";
        expect(isSettingsEqual(a, b)).toBe(false);
    });
});
