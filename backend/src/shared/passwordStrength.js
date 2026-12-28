
import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import * as commonPackage from '@zxcvbn-ts/language-common';
import * as englishPackage from '@zxcvbn-ts/language-en';

// Khởi tạo bộ đánh giá mật khẩu
const options = {
    translations: englishPackage.translations,

    graphs: commonPackage.adjacencyGraphs,

    dictionary: {
        ...commonPackage.dictionary,
        ...englishPackage.dictionary,
    },
};

const zxcvbn = new ZxcvbnFactory(options);

// Đánh giá độ mạnh mật khẩu
export function checkPasswordStrength(password, userInputs = []) {
    if (typeof password !== 'string' || !password) {
        return {
            score: 0,
            level: 'very-weak',
            isStrong: false,
            warning: 'Vui lòng nhập mật khẩu',
            suggestions: [],
        };
    }

    const safeInputs = Array.isArray(userInputs)
        ? userInputs.filter((v) => typeof v === 'string' && v.trim())
        : [];
    const result = zxcvbn.check(password, safeInputs);

    const levels = [
        'very-weak',
        'weak',
        'medium',
        'strong',
        'very-strong',
    ];

    return {
        score: result.score,
        level: levels[result.score],
        isStrong: result.score >= 3 && password.length >= 8,
        warning: result.feedback.warning,
        suggestions: result.feedback.suggestions,
    };
}
