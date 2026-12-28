// ========== External imports ==========
import { describe, expect, it } from "vitest";

// ========== Internal imports ==========
import {
    driveLetterRemoteWarning,
    findDriveLetterRemotes,
    isDriveLetterRemoteName,
    isNumericRemoteName,
    looksLikeDriveLetterRemotePath,
    validateNewRemoteName,
    validateRenameRemoteName,
} from "@/shared/remote-name";

describe("한 글자 리모트 이름", () => {
    it.each([
        ["a", true],
        ["Z", true],
        ["ab", false],
        ["1", false],
        ["가", false],
        ["", false],
    ])("isDriveLetterRemoteName(%j) → %s", (name, expected) => {
        expect(isDriveLetterRemoteName(name)).toBe(expected);
    });

    it("목록에서 한 글자 이름만 원래 순서대로 고른다", () => {
        expect(findDriveLetterRemotes(["gdrive", "x", "ab", "Y"])).toEqual(["x", "Y"]);
    });

    it("경고 문구", () => {
        expect(driveLetterRemoteWarning([])).toBeNull();
        const one = driveLetterRemoteWarning(["x"]);
        expect(one).toContain("‘x:’");
        expect(one).toContain("두 글자 이상");
        expect(one).toContain("‘이름 변경’");
        expect(driveLetterRemoteWarning(["a", "b"])).toContain("‘a:’, ‘b:’ 리모트는");
    });

    it.each([
        ["x:folder", true],
        ["  x:folder  ", true],
        ["x:\\folder", false],
        ["x:/f", false],
        ["ab:f", false],
        ["x:", false],
    ])("looksLikeDriveLetterRemotePath(%j) → %s", (raw, expected) => {
        expect(looksLikeDriveLetterRemotePath(raw)).toBe(expected);
    });
});

describe("새 리모트 이름 검사(INT-006 FR-5)", () => {
    it.each([
        ["gdrive", null],
        ["ab", null],
        ["한글", null],
        ["a.b+c@d_e-f", null],
        ["my-remote", null],
    ])("%j는 쓸 수 있다", (name, expected) => {
        expect(validateNewRemoteName(name)).toBe(expected);
    });

    it.each([
        ["x", "두 글자"],
        ["a b", "공백"],
        [" ab", "앞뒤"],
        ["ab ", "앞뒤"],
        ["-ab", "-로 시작"],
        ["ab-", "-로 시작"],
        ["a:b", "글자·숫자"],
        ["a/b", "글자·숫자"],
        ["a\\b", "글자·숫자"],
        ["", "두 글자"],
    ])("%j는 거부한다", (name, contains) => {
        expect(validateNewRemoteName(name)).toContain(contains);
    });

    it("기존 이름과 대소문자만 달라도 거부한다", () => {
        expect(validateNewRemoteName("AB", ["ab"])).toContain("이미 있습니다");
        expect(validateNewRemoteName("ab2", ["ab"])).toBeNull();
    });
});

describe("리모트 이름 변경 검사 (INT-20261228-131814 AC-2)", () => {
    it.each([
        ["2", true],
        ["+5", true],
        ["-5", true],
        [" 12 ", true],
        ["2a", false],
        ["1.5", false],
        ["", false],
    ])("isNumericRemoteName(%j) → %s", (name, expected) => {
        expect(isNumericRemoteName(name)).toBe(expected);
    });

    it.each([
        ["old-a", "new-a"],
        ["x", "new-a"],
        ["내 드라이브", "a.b+c@d_e-f"],
        ["old-a", "2a"],
    ])("%j → %j는 바꿀 수 있다", (from, to) => {
        expect(validateRenameRemoteName(from, to, [from, "wrap"])).toBeNull();
    });

    it.each([
        ["2", "new-a", "목록 번호"],
        ["old-a", "123", "숫자로만"],
        ["old-a", "+12", "숫자로만"],
        ["old-a", "한글", "영문"],
        ["old-a", "OLD-A", "대소문자만"],
        ["old-a", "old-a", "지금 이름과"],
        ["old-a", "wrap", "이미 있습니다"],
        ["old-a", "WRAP", "이미 있습니다"],
        ["old-a", "x", "두 글자"],
        ["old-a", "a b", "공백"],
        ["old-a", "a\nb", "글자·숫자"],
    ])("%j → %j는 거부한다", (from, to, contains) => {
        expect(validateRenameRemoteName(from, to, [from, "wrap"])).toContain(contains);
    });
});
