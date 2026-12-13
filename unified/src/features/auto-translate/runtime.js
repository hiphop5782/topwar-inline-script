// Adapted from user-provided TopWar Auto Translate v1.2.6.
export const TRANSLATOR_LANGUAGES = [
        { value: 'en',      label: 'English',    code: 'EN'   },
        { value: 'de',      label: 'Deutsch',    code: 'DE'   },
        { value: 'ja',      label: '日本語',      code: 'JA'   },
        { value: 'ko',      label: '한국어',      code: 'KO'   },
        { value: 'ru',      label: 'Русский',    code: 'RU'   },
        { value: 'fr',      label: 'Français',   code: 'FR'   },
        { value: 'ar',      label: 'العربية',    code: 'AR'   },
        { value: 'zh-Hans', label: '简体中文',     code: 'ZH-S' },
        { value: 'zh-Hant', label: '繁體中文',     code: 'ZH-T' },
        { value: 'es',      label: 'Español',    code: 'ES'   },
        { value: 'it',      label: 'Italiano',   code: 'IT'   },
        { value: 'pt',      label: 'Português',  code: 'PT'   },
        { value: 'tr',      label: 'Türkçe',     code: 'TR'   },
        { value: 'pl',      label: 'Polski',     code: 'PL'   },
        { value: 'id',      label: 'Indonesia',  code: 'ID'   },
        { value: 'th',      label: 'ภาษาไทย',    code: 'TH'   },
        { value: 'vi',      label: 'Tiếng Việt', code: 'VI'   }
    ];
export function installAutoTranslator() {
    'use strict';

    const APP_KEY = '__TOPWAR_AUTO_TRANSLATE__';
    const STORAGE_KEY = 'topwar_auto_translate_v1';
    const POSITION_KEY = 'topwar_auto_translate_position_v1';

    if (window[APP_KEY]) {
        if (!window[APP_KEY].destroyed) return window[APP_KEY];
    }

    const CONFIG = {
        scanInterval: 120,
        translateTimeout: 5000,
        maxConcurrent: 1,
        minVisibleRatio: 0.10,
        failedCooldown: 3000,
        waitForGameInterval: 500,
        clickDelayMin: 280,
        clickDelayMax: 520,

        // 핵심 정책:
        // "번역 제외 언어"라고 충분히 확신할 때만 제외.
        // 애매하거나 unknown이면 번역한다.
        exclusionConfidence: 0.88
    };

    const LANGUAGES = TRANSLATOR_LANGUAGES;

    const LANGUAGE_SET = new Set(LANGUAGES.map(x => x.value));
    const LANGUAGE_CODE = Object.fromEntries(LANGUAGES.map(x => [x.value, x.code]));

    // 라틴 문자 언어는 짧은 게임 채팅에서 본질적으로 구분이 어렵다.
    // 따라서 "정확히 맞힐 것"이 아니라 "확신이 들 때만 제외"하도록
    // 강한 단어/철자 특징만 사용한다.
    const LATIN_HINTS = {
        en: [
            'the','and','you','your','we','they','this','that','not','dont','don’t',
            'cant','can’t','will','would','with','for','from','have','has','just',
            'thanks','thank','hello','good','today','tomorrow','why','what','who',
            'how','im','i’m','i','are','is','was','were','seen','never','sure',
            'close','already','broke','donate'
        ],
        de: [
            'und','nicht','ich','du','wir','ihr','ist','sind','mit','für','auf','auch',
            'aber','noch','schon','danke','bitte','hallo','gut','heute','morgen',
            'warum','was','wer','wie','kein','keine','euch','euer'
        ],
        fr: [
            'le','la','les','un','une','des','et','pas','je','tu','nous','vous','est',
            'sont','avec','pour','mais','oui','non','merci','bonjour','salut','bien',
            'très','encore','aujourd','quoi','qui','comment','jamais'
        ],
        es: [
            'el','la','los','las','un','una','y','no','yo','tú','tu','nosotros',
            'vosotros','es','son','con','para','pero','sí','si','gracias','hola',
            'bien','muy','hoy','mañana','porque','qué','que','quién','como','cómo'
        ],
        it: [
            'il','lo','la','gli','le','un','una','e','non','io','tu','noi','voi','è',
            'sono','con','per','ma','sì','si','grazie','ciao','bene','molto','oggi',
            'domani','perché','che','chi','come'
        ],
        pt: [
            'o','a','os','as','um','uma','e','não','nao','eu','tu','nós','nos','vocês',
            'voces','é','são','sao','com','para','mas','sim','obrigado','obrigada',
            'olá','ola','bem','muito','hoje','amanhã','amanha','porque','que','quem','como'
        ],
        tr: [
            've','de','da','bir','bu','şu','ben','sen','biz','siz','değil','degil','ile',
            'için','icin','ama','evet','hayır','hayir','teşekkür','tesekkur','merhaba',
            'selam','iyi','çok','cok','bugün','bugun','yarın','yarin','neden','ne','kim','nasıl','nasil'
        ],
        pl: [
            'i','nie','ja','ty','my','wy','jest','są','sa','z','dla','ale','tak',
            'dziękuję','dziekuje','proszę','prosze','cześć','czesc','dobrze','bardzo',
            'dzisiaj','jutro','dlaczego','co','kto','jak','nigdy'
        ],
        id: [
            'dan','tidak','saya','aku','kamu','kita','kami','mereka','adalah','dengan',
            'untuk','tapi','tetapi','ya','terima','kasih','halo','hai','baik','sangat',
            'hari','besok','kenapa','apa','siapa','bagaimana','belum','sudah'
        ],
        vi: [
            'và','không','tôi','mình','bạn','chúng','họ','là','với','cho','nhưng','vâng',
            'cảm','ơn','xin','chào','tốt','rất','hôm','nay','ngày','mai','tại','sao',
            'gì','ai','như','thế','đã','chưa'
        ]
    };

    function defaultLanguage() {
        const lang = String(navigator.language || 'en').toLowerCase();

        if (lang.startsWith('zh-tw') || lang.startsWith('zh-hk') || lang.startsWith('zh-mo')) return 'zh-Hant';
        if (lang.startsWith('zh')) return 'zh-Hans';
        if (lang.startsWith('de')) return 'de';
        if (lang.startsWith('ja')) return 'ja';
        if (lang.startsWith('ko')) return 'ko';
        if (lang.startsWith('ru')) return 'ru';
        if (lang.startsWith('fr')) return 'fr';
        if (lang.startsWith('ar')) return 'ar';
        if (lang.startsWith('es')) return 'es';
        if (lang.startsWith('it')) return 'it';
        if (lang.startsWith('pt')) return 'pt';
        if (lang.startsWith('tr')) return 'tr';
        if (lang.startsWith('pl')) return 'pl';
        if (lang.startsWith('id')) return 'id';
        if (lang.startsWith('th')) return 'th';
        if (lang.startsWith('vi')) return 'vi';
        return 'en';
    }

    function normalizeLanguage(value) {
        if (value === 'zh') return 'zh-Hans'; // v1.0 마이그레이션
        return LANGUAGE_SET.has(value) ? value : defaultLanguage();
    }

    function loadSettings() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            return { language: normalizeLanguage(saved.language || defaultLanguage()) };
        } catch (_) {
            return { language: defaultLanguage() };
        }
    }

    const settings = loadSettings();

    function saveSettings() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                language: settings.language
            }));
        } catch (_) {}
    }

    const state = {
        enabled: false,
        destroyed: false,
        started: false,
        activeCount: 0,
        translatedCount: 0,
        processing: new WeakMap(),
        cooldown: new WeakMap(),
        languageCache: new Map(),
        ui: {}
    };

    window[APP_KEY] = state;

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    function randomClickDelay() {
        const min = CONFIG.clickDelayMin;
        const max = CONFIG.clickDelayMax;
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function findAll(node, name, result = []) {
        if (!node) return result;
        if (node.name === name) result.push(node);

        for (const child of node.children || []) {
            findAll(child, name, result);
        }

        return result;
    }

    function findRecursive(node, name) {
        if (!node) return null;
        if (node.name === name) return node;

        for (const child of node.children || []) {
            const found = findRecursive(child, name);
            if (found) return found;
        }

        return null;
    }

    function getLabelText(node) {
        if (!node || !node.activeInHierarchy) return '';

        try {
            const label = node.getComponent?.(cc.Label);
            return label ? String(label.string ?? '').trim() : '';
        } catch (_) {
            return '';
        }
    }

    function getMessageInfo(item) {
        const normalNode = findRecursive(item, 'otherMsgLabel');
        const normalText = getLabelText(normalNode);

        if (normalText) {
            return {
                type: 'LABEL',
                text: normalText,
                languageText: normalText,
                renderNodes: [normalNode]
            };
        }

        const richRoot = findRecursive(item, 'otherRichLabel');

        if (!richRoot || !richRoot.activeInHierarchy) {
            return null;
        }

        const parts = [];
        const languageParts = [];
        const renderNodes = [];

        function walk(node) {
            if (!node || !node.activeInHierarchy) return;
            if (node.name === 'responseNode') return;

            if (node.name === 'RICHTEXT_CHILD') {
                const text = getLabelText(node);

                if (text) {
                    parts.push(text);
                    renderNodes.push(node);

                    if (!text.trim().startsWith('@')) {
                        languageParts.push(text);
                    }
                }
            }

            for (const child of node.children || []) {
                walk(child);
            }
        }

        walk(richRoot);

        const text = parts.join(' ').replace(/\s+/g, ' ').trim();

        if (!text) return null;

        return {
            type: 'RICH',
            text,
            languageText: languageParts.join(' ').replace(/\s+/g, ' ').trim(),
            renderNodes: renderNodes.length ? renderNodes : [richRoot]
        };
    }

    function hasTranslatableText(info) {
        if (!info) return false;

        // RichText는 @멘션을 제외한 실제 본문만 검사한다.
        // 멘션만 있는 메시지는 languageText가 비어 있으므로 번역 대상에서 제외된다.
        const text = String(
            info.type === 'RICH'
                ? (info.languageText || '')
                : (info.text || '')
        ).trim();

        if (!text) return false;

        // 이모지/기호/숫자-only 메시지는 제외
        return /\p{L}/u.test(text);
    }

    function isTranslated(item) {
        const translated = findRecursive(item, 'translateMsgLabel');
        const feedback = findRecursive(item, 'translateFeedBack');

        return (
            translated?.activeInHierarchy === true ||
            feedback?.activeInHierarchy === true
        );
    }

    function isTranslating(item) {
        const translating = findRecursive(item, 'translatingNode');
        return translating?.activeInHierarchy === true;
    }

    function cleanForLanguage(text) {
        return String(text || '')
            .replace(/https?:\/\/\S+/gi, ' ')
            .replace(/@\S+/g, ' ')
            .replace(/\[[A-Za-z0-9_-]{1,20}\]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function getWords(text) {
        return cleanForLanguage(text)
            .toLocaleLowerCase()
            .match(/\p{L}+/gu) || [];
    }

    function countMatches(text, regex) {
        return (text.match(regex) || []).length;
    }

    function confidenceFromRatio(count, total, minCount = 2) {
        if (count < minCount || total <= 0) return 0;

        const ratio = count / total;

        if (ratio >= 0.90) return 0.99;
        if (ratio >= 0.75) return 0.96;
        if (ratio >= 0.60) return 0.92;
        if (ratio >= 0.45) return 0.88;
        return 0;
    }

    function detectChineseVariant(text) {
        // 간체/번체 구분에 도움이 되는 흔한 차이 문자.
        // 공통 한자만 있는 문장은 intentionally unknown 처리한다.
        const simplifiedChars =
            /[这们来个为国说时会对里后发过东与开关门车书长体见气点实无从现还进边变头么让学间问几经当种样应动线级]/g;

        const traditionalChars =
            /[這們來個為國說時會對裡後發過東與開關門車書長體見氣點實無從現還進邊變頭麼讓學間問幾經當種樣應動線級]/g;

        const s = countMatches(text, simplifiedChars);
        const t = countMatches(text, traditionalChars);

        if (s >= 1 && t === 0) {
            return {
                language: 'zh-Hans',
                confidence: s >= 2 ? 0.99 : 0.94,
                reason: 'simplified-distinctive'
            };
        }

        if (t >= 1 && s === 0) {
            return {
                language: 'zh-Hant',
                confidence: t >= 2 ? 0.99 : 0.94,
                reason: 'traditional-distinctive'
            };
        }

        return {
            language: 'unknown',
            confidence: 0,
            reason: 'chinese-variant-ambiguous'
        };
    }

    function orthographicBoost(text, language) {
        const lower = cleanForLanguage(text).toLocaleLowerCase();

        switch (language) {
            case 'de':
                return /[äöüß]/i.test(lower) ? 5 : 0;

            case 'fr':
                return /[àâçèêëîïôùûÿœ]/i.test(lower) ? 5 : 0;

            case 'es':
                return /[ñ¿¡]/i.test(lower) ? 7 :
                       /[áéíóúü]/i.test(lower) ? 3 : 0;

            case 'it':
                return /[àèìòù]/i.test(lower) ? 3 : 0;

            case 'pt':
                return /[ãõ]/i.test(lower) ? 7 :
                       /[áâàçéêíóôú]/i.test(lower) ? 3 : 0;

            case 'tr':
                return /[ğış]/i.test(lower) ? 8 :
                       /[çöü]/i.test(lower) ? 3 : 0;

            case 'pl':
                return /[ąćęłńśźż]/i.test(lower) ? 8 : 0;

            case 'vi':
                return /[ăâđêôơư]/i.test(lower) ? 8 :
                       /[ạảãấầẩẫậắằẳẵặẹẻẽếềểễệịỉĩọỏõốồổỗộớờởỡợụủũứừửữựỵỷỹ]/i.test(lower) ? 8 :
                       /[áàéèíìóòúùýỳ]/i.test(lower) ? 3 : 0;

            default:
                return 0;
        }
    }

    function scoreLatinLanguage(text, language) {
        const words = getWords(text);
        if (!words.length) return 0;

        const hints = new Set(LATIN_HINTS[language] || []);
        let score = orthographicBoost(text, language);

        for (const word of words) {
            if (hints.has(word)) {
                score += 2;
            }
        }

        return score;
    }

    function detectLatinLanguage(text) {
        const words = getWords(text);

        // 너무 짧으면 언어를 확정하지 않는다.
        const letterCount = countMatches(cleanForLanguage(text), /[A-Za-zÀ-ÖØ-öø-ÿĀ-žẠ-ỹ]/g);

        if (words.length < 2 || letterCount < 5) {
            return {
                language: 'unknown',
                confidence: 0,
                reason: 'latin-too-short'
            };
        }

        const candidates = ['en','de','fr','es','it','pt','tr','pl','id','vi']
            .map(language => ({
                language,
                score: scoreLatinLanguage(text, language)
            }))
            .sort((a, b) => b.score - a.score);

        const best = candidates[0];
        const second = candidates[1];

        if (!best || best.score <= 0) {
            return {
                language: 'unknown',
                confidence: 0,
                reason: 'latin-no-evidence'
            };
        }

        const margin = best.score - (second?.score || 0);

        // 강한 철자 특징 또는 여러 개의 단어 힌트가 있어야 확정.
        let confidence = 0;

        if (best.score >= 8 && margin >= 3) confidence = 0.99;
        else if (best.score >= 6 && margin >= 3) confidence = 0.96;
        else if (best.score >= 5 && margin >= 2) confidence = 0.93;
        else if (best.score >= 4 && margin >= 2) confidence = 0.89;

        if (confidence < CONFIG.exclusionConfidence) {
            return {
                language: 'unknown',
                confidence,
                reason: `latin-ambiguous:${best.language}:${best.score}/${second?.score || 0}`
            };
        }

        return {
            language: best.language,
            confidence,
            reason: `latin-strong:${best.score}/${second?.score || 0}`
        };
    }

    function detectLanguageConfidently(text) {
        const cleaned = cleanForLanguage(text);

        if (!cleaned) {
            return {
                language: 'unknown',
                confidence: 0,
                reason: 'empty'
            };
        }

        // 캐시
        const cacheKey = cleaned;
        const cached = state.languageCache.get(cacheKey);
        if (cached) return cached;

        const hangul = countMatches(cleaned, /[가-힣ㄱ-ㅎㅏ-ㅣ]/g);
        const kana = countMatches(cleaned, /[\u3040-\u30ff\uff66-\uff9d]/g);
        const han = countMatches(cleaned, /[\u3400-\u4dbf\u4e00-\u9fff]/g);
        const cyrillic = countMatches(cleaned, /[\u0400-\u04FF]/g);
        const arabic = countMatches(cleaned, /[\u0600-\u06FF]/g);
        const thai = countMatches(cleaned, /[\u0E00-\u0E7F]/g);
        const latin = countMatches(cleaned, /[A-Za-zÀ-ÖØ-öø-ÿĀ-žẠ-ỹ]/g);

        const total = hangul + kana + han + cyrillic + arabic + thai + latin;

        let result = {
            language: 'unknown',
            confidence: 0,
            reason: 'unknown'
        };

        if (!total) {
            state.languageCache.set(cacheKey, result);
            return result;
        }

        // 문자 체계가 명확한 언어는 높은 확률로 판정.
        if (hangul >= 2) {
            const conf = confidenceFromRatio(hangul, total, 2);
            if (conf >= CONFIG.exclusionConfidence) {
                result = { language: 'ko', confidence: conf, reason: 'hangul-script' };
            }
        }

        if (result.language === 'unknown' && kana >= 1) {
            const ratio = (kana + han) / total;

            if (kana >= 2 && ratio >= 0.50) {
                result = { language: 'ja', confidence: 0.98, reason: 'kana-script' };
            } else if (kana >= 1 && ratio >= 0.70) {
                result = { language: 'ja', confidence: 0.93, reason: 'kana+han-script' };
            }
        }

        if (result.language === 'unknown' && cyrillic >= 3) {
            const conf = confidenceFromRatio(cyrillic, total, 3);
            if (conf >= CONFIG.exclusionConfidence) {
                result = { language: 'ru', confidence: conf, reason: 'cyrillic-script' };
            }
        }

        if (result.language === 'unknown' && arabic >= 3) {
            const conf = confidenceFromRatio(arabic, total, 3);
            if (conf >= CONFIG.exclusionConfidence) {
                result = { language: 'ar', confidence: conf, reason: 'arabic-script' };
            }
        }

        if (result.language === 'unknown' && thai >= 3) {
            const conf = confidenceFromRatio(thai, total, 3);
            if (conf >= CONFIG.exclusionConfidence) {
                result = { language: 'th', confidence: conf, reason: 'thai-script' };
            }
        }

        // 일본어 Kana가 없고 한자만 있는 경우에만 중국어 변형 시도.
        if (
            result.language === 'unknown' &&
            han >= 1 &&
            kana === 0 &&
            hangul === 0 &&
            cyrillic === 0 &&
            arabic === 0 &&
            thai === 0
        ) {
            result = detectChineseVariant(cleaned);
        }

        // 라틴 문자 언어는 강한 근거가 있을 때만 확정.
        if (
            result.language === 'unknown' &&
            latin >= 2 &&
            hangul === 0 &&
            kana === 0 &&
            han === 0 &&
            cyrillic === 0 &&
            arabic === 0 &&
            thai === 0
        ) {
            result = detectLatinLanguage(cleaned);
        }

        // 캐시가 끝없이 커지지 않도록 가볍게 제한.
        if (state.languageCache.size > 1000) {
            state.languageCache.clear();
        }

        state.languageCache.set(cacheKey, result);
        return result;
    }

    function shouldExcludeFromTranslation(text, selectedLanguage) {
        const detection = detectLanguageConfidently(text);

        const exclude =
            detection.language === selectedLanguage &&
            detection.confidence >= CONFIG.exclusionConfidence;

        return {
            exclude,
            detection
        };
    }

    function findChatView(item) {
        let node = item;

        while (node) {
            if (node.name === 'view') {
                const parent = node.parent;

                if (
                    parent &&
                    (
                        parent.name === 'chatScrollView' ||
                        parent.getComponent?.(cc.ScrollView)
                    )
                ) {
                    return node;
                }
            }

            node = node.parent;
        }

        return null;
    }

    function unionRects(nodes) {
        let result = null;

        for (const node of nodes || []) {
            if (!node || !node.activeInHierarchy) continue;

            try {
                const r = node.getBoundingBoxToWorld();

                if (!r || r.width <= 0 || r.height <= 0) {
                    continue;
                }

                if (!result) {
                    result = {
                        xMin: r.xMin,
                        xMax: r.xMax,
                        yMin: r.yMin,
                        yMax: r.yMax
                    };
                } else {
                    result.xMin = Math.min(result.xMin, r.xMin);
                    result.xMax = Math.max(result.xMax, r.xMax);
                    result.yMin = Math.min(result.yMin, r.yMin);
                    result.yMax = Math.max(result.yMax, r.yMax);
                }
            } catch (_) {}
        }

        if (!result) return null;

        result.width = result.xMax - result.xMin;
        result.height = result.yMax - result.yMin;

        return result;
    }

    function getVisibleRatio(messageRect, viewRect) {
        if (!messageRect || !viewRect) return 0;

        const bottom = Math.max(messageRect.yMin, viewRect.yMin);
        const top = Math.min(messageRect.yMax, viewRect.yMax);
        const visibleHeight = Math.max(0, top - bottom);

        if (visibleHeight <= 0) return 0;

        return visibleHeight / Math.max(1, messageRect.height);
    }

    function getVisibility(item, info) {
        if (!item?.activeInHierarchy) {
            return { visible: false, ratio: 0 };
        }

        const view = findChatView(item);

        if (!view || !view.activeInHierarchy) {
            return { visible: false, ratio: 0 };
        }

        try {
            const viewRect = view.getBoundingBoxToWorld();
            let messageRect = unionRects(info.renderNodes);

            if (!messageRect) {
                const r = item.getBoundingBoxToWorld();

                messageRect = {
                    xMin: r.xMin,
                    xMax: r.xMax,
                    yMin: r.yMin,
                    yMax: r.yMax,
                    width: r.width,
                    height: r.height
                };
            }

            const ratio = getVisibleRatio(messageRect, viewRect);

            return {
                visible: ratio >= CONFIG.minVisibleRatio,
                ratio
            };
        } catch (_) {
            return { visible: false, ratio: 0 };
        }
    }

    function getTranslateComponent(item) {
        return (
            item?._components?.find(
                c => c && typeof c.aiTranslateClick === 'function'
            )
        ) || null;
    }

    function isCooldown(item, text) {
        const data = state.cooldown.get(item);

        if (!data || data.text !== text) {
            return false;
        }

        return Date.now() < data.until;
    }

    function setCooldown(item, text) {
        state.cooldown.set(item, {
            text,
            until: Date.now() + CONFIG.failedCooldown
        });
    }

    function scanCurrentScreen() {
        const scene = cc.director.getScene();

        if (!scene) {
            return { open: false, rows: [] };
        }

        const items = findAll(scene, 'NNewChatItemV5');
        const rows = [];
        let open = false;

        for (const item of items) {
            const view = findChatView(item);

            if (view?.activeInHierarchy) {
                open = true;
            }

            const info = getMessageInfo(item);
            if (!info) continue;

            const visibility = getVisibility(item, info);
            if (!visibility.visible) continue;

            const meaningful = hasTranslatableText(info);
            const translated = isTranslated(item);
            const translating = isTranslating(item);

            const languageDecision = shouldExcludeFromTranslation(
                info.type === 'RICH'
                    ? (info.languageText || '')
                    : (info.text || ''),
                settings.language
            );

            const comp = getTranslateComponent(item);
            const processing = state.processing.has(item);
            const cooldown = isCooldown(item, info.text);

            const candidate =
                meaningful &&
                !translated &&
                !translating &&
                !languageDecision.exclude &&
                !!comp &&
                !processing &&
                !cooldown;

            rows.push({
                item,
                info,
                comp,
                meaningful,
                translated,
                translating,

                // 새 정책
                excludedLanguage: languageDecision.exclude,
                detectedLanguage: languageDecision.detection.language,
                languageConfidence: languageDecision.detection.confidence,
                languageReason: languageDecision.detection.reason,

                processing,
                cooldown,
                candidate,
                visibleRatio: visibility.ratio
            });
        }

        return { open, rows };
    }

    async function waitTranslation(item, originalText) {
        const started = Date.now();

        while (Date.now() - started < CONFIG.translateTimeout) {
            if (state.destroyed) {
                return 'destroyed';
            }

            if (isTranslated(item)) {
                return 'success';
            }

            const current = getMessageInfo(item);

            if (!current || current.text !== originalText) {
                return 'changed';
            }

            await sleep(50);
        }

        return 'timeout';
    }

    async function processTarget(target) {
        const item = target.item;
        const originalText = target.info.text;

        if (state.processing.has(item)) {
            return;
        }

        state.processing.set(item, originalText);
        state.activeCount++;
        refreshButton();

        try {
            const latest = getMessageInfo(item);

            if (!latest || latest.text !== originalText) {
                return;
            }

            if (!getVisibility(item, latest).visible) {
                return;
            }

            if (isTranslated(item) || isTranslating(item)) {
                return;
            }

            // 클릭 직전 언어 판정을 다시 수행.
            // 애매하면 번역한다.
            const decision = shouldExcludeFromTranslation(
                latest.type === 'RICH'
                    ? (latest.languageText || '')
                    : (latest.text || ''),
                settings.language
            );

            if (decision.exclude) {
                return;
            }

            if (!state.enabled || state.destroyed) return;
            target.comp.aiTranslateClick();

            // v1.2.3:
            // 번역 결과 완료까지 기다리지 않는다.
            // 사람이 빠르게 메시지별 번역 버튼을 순서대로 누르는 것처럼
            // 클릭 간격만 제어하고 다음 메시지로 넘어간다.
            state.translatedCount++;
            updatePanelStatus();
        } catch (error) {
            setCooldown(item, originalText);
            console.warn('[TopWar Auto Translate] 번역 호출 오류:', originalText, error);
        } finally {
            if (state.processing.get(item) === originalText) {
                state.processing.delete(item);
            }

            state.activeCount = Math.max(0, state.activeCount - 1);
            refreshButton();
            updatePanelStatus();
        }
    }

    async function scheduler() {
        while (!state.destroyed) {
            if (!state.enabled) {
                await sleep(100);
                continue;
            }

            const scan = scanCurrentScreen();

            if (!scan.open) {
                updatePanelStatus(false);
                await sleep(250);
                continue;
            }

            const freeSlots = CONFIG.maxConcurrent - state.activeCount;

            if (freeSlots > 0) {
                const candidates = scan.rows
                    .filter(row => row.candidate)
                    .slice(0, freeSlots);

                for (const target of candidates) {
                    await processTarget(target);

                    if (state.enabled && !state.destroyed) {
                        await sleep(randomClickDelay());
                    }
                }
            }

            updatePanelStatus(true);
            await sleep(CONFIG.scanInterval);
        }
    }

    function debugCurrentScreen() {
        const scan = scanCurrentScreen();

        console.log('========== TOPWAR AUTO TRANSLATE DEBUG ==========');
        console.log(
            '번역 제외 언어:',
            settings.language,
            LANGUAGE_CODE[settings.language],
            '| 제외 확신도 기준:',
            CONFIG.exclusionConfidence
        );
        console.log('빠른 순차 클릭:', state.activeCount, '/', CONFIG.maxConcurrent, '| 랜덤 클릭 간격:', CONFIG.clickDelayMin + '~' + CONFIG.clickDelayMax + 'ms');

        console.table(
            scan.rows.map((x, i) => ({
                no: i,
                type: x.info.type,
                message: x.info.text,
                visible: Math.round(x.visibleRatio * 100) + '%',
                detected: x.detectedLanguage,
                confidence: Math.round(x.languageConfidence * 100) + '%',
                reason: x.languageReason,
                excluded: x.excludedLanguage,
                translated: x.translated,
                translating: x.translating,
                meaningful: x.meaningful,
                processing: x.processing,
                cooldown: x.cooldown,
                candidate: x.candidate
            }))
        );

        return scan;
    }

    state.debug = debugCurrentScreen;
    state.detectLanguage = detectLanguageConfidently;

    function loadSavedPosition() {
        try {
            const data = JSON.parse(localStorage.getItem(POSITION_KEY) || 'null');
            if (!data || !Number.isFinite(data.left) || !Number.isFinite(data.top)) return null;
            return data;
        } catch (_) { return null; }
    }

    function savePosition(left, top) {
        try { localStorage.setItem(POSITION_KEY, JSON.stringify({ left, top })); } catch (_) {}
    }

    function clampRootToViewport(root) {
        if (!root) return;
        const rect = root.getBoundingClientRect();
        const maxLeft = Math.max(0, window.innerWidth - rect.width);
        const maxTop = Math.max(0, window.innerHeight - rect.height);
        const left = Math.max(0, Math.min(rect.left, maxLeft));
        const top = Math.max(0, Math.min(rect.top, maxTop));
        root.style.left = `${left}px`;
        root.style.top = `${top}px`;
        root.style.right = 'auto';
        root.style.bottom = 'auto';
        savePosition(left, top);
    }

    function buildUI() {
        const root = document.createElement('div');

        Object.assign(root.style, {
            position: 'fixed',
            right: '8px',
            bottom: '48px',
            zIndex: '2147483647',
            fontFamily: 'Arial, sans-serif',
            userSelect: 'none'
        });

        [
            'pointerdown',
            'mousedown',
            'mouseup',
            'touchstart',
            'touchend'
        ].forEach(type => {
            root.addEventListener(type, e => e.stopPropagation());
        });

        const button = document.createElement('button');

        Object.assign(button.style, {
            minWidth: '34px',
            width: 'auto',
            height: '27px',
            padding: '0 6px',
            borderRadius: '7px',
            border: '1px solid rgba(255,255,255,.28)',
            color: '#fff',
            background: 'rgba(45,45,45,.80)',
            fontSize: '10px',
            fontWeight: '800',
            lineHeight: '25px',
            textAlign: 'center',
            cursor: 'pointer',
            opacity: '.90',
            boxShadow: '0 1px 5px rgba(0,0,0,.35)',
            letterSpacing: '-0.2px',
            touchAction: 'none'
        });

        // Draggable control
        let pointerDown = false;
        let dragged = false;
        let suppressClick = false;
        let pointerId = null;
        let startX = 0;
        let startY = 0;
        let startLeft = 0;
        let startTop = 0;
        const DRAG_THRESHOLD = 5;

        function applySavedPosition() {
            const saved = loadSavedPosition();
            if (!saved) return;
            root.style.left = `${saved.left}px`;
            root.style.top = `${saved.top}px`;
            root.style.right = 'auto';
            root.style.bottom = 'auto';
            requestAnimationFrame(() => clampRootToViewport(root));
        }

        button.addEventListener('pointerdown', e => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            pointerDown = true; dragged = false; suppressClick = false; pointerId = e.pointerId;
            const rect = root.getBoundingClientRect();
            startX = e.clientX; startY = e.clientY; startLeft = rect.left; startTop = rect.top;
            try { button.setPointerCapture(e.pointerId); } catch (_) {}
            e.stopPropagation();
        });

        button.addEventListener('pointermove', e => {
            if (!pointerDown || e.pointerId !== pointerId) return;
            const dx = e.clientX - startX; const dy = e.clientY - startY;
            if (!dragged && Math.hypot(dx, dy) >= DRAG_THRESHOLD) dragged = true;
            if (!dragged) return;
            e.preventDefault(); e.stopPropagation();
            const maxLeft = Math.max(0, window.innerWidth - root.offsetWidth);
            const maxTop = Math.max(0, window.innerHeight - root.offsetHeight);
            const left = Math.max(0, Math.min(startLeft + dx, maxLeft));
            const top = Math.max(0, Math.min(startTop + dy, maxTop));
            root.style.left = `${left}px`; root.style.top = `${top}px`;
            root.style.right = 'auto'; root.style.bottom = 'auto';
        });

        function finishDrag(e) {
            if (!pointerDown || e.pointerId !== pointerId) return;
            pointerDown = false;
            try { button.releasePointerCapture(e.pointerId); } catch (_) {}
            if (dragged) {
                const rect = root.getBoundingClientRect();
                savePosition(rect.left, rect.top);
                suppressClick = true;
                setTimeout(() => { suppressClick = false; }, 0);
            }
            pointerId = null;
        }
        button.addEventListener('pointerup', finishDrag);
        button.addEventListener('pointercancel', finishDrag);

        const panel = document.createElement('div');

        Object.assign(panel.style, {
            display: 'none',
            position: 'absolute',
            right: '0',
            bottom: '33px',
            width: '205px',
            padding: '9px',
            background: 'rgba(18,18,20,.95)',
            color: '#eee',
            border: '1px solid rgba(255,255,255,.16)',
            borderRadius: '7px',
            boxShadow: '0 3px 12px rgba(0,0,0,.45)',
            backdropFilter: 'blur(4px)',
            fontSize: '11px'
        });

        const options = LANGUAGES
            .map(x => `<option value="${x.value}">${x.label} (${x.code})</option>`)
            .join('');

        panel.innerHTML = `
            <div style="font-size:12px;font-weight:700;margin-bottom:8px;">
                자동 번역
            </div>

            <div style="font-size:10px;opacity:.65;margin-bottom:4px;">
                번역 제외 언어
            </div>

            <select data-role="language" style="
                width:100%;
                height:27px;
                background:#29292d;
                color:#fff;
                border:1px solid #555;
                border-radius:4px;
                padding:0 5px;
                font-size:11px;
                margin-bottom:8px;
            ">
                ${options}
            </select>

            <div style="
                padding:6px;
                background:rgba(255,255,255,.055);
                border-radius:4px;
                line-height:1.6;
                margin-bottom:7px;
            ">
                상태: <span data-role="status">OFF</span><br>
                완료: <span data-role="count">0</span>
            </div>

            <button data-role="debug" style="
                width:100%;
                height:24px;
                border:1px solid #555;
                border-radius:4px;
                background:#29292d;
                color:#ddd;
                cursor:pointer;
                font-size:10px;
            ">
                현재 화면 진단
            </button>

            <div style="
                margin-top:6px;
                font-size:9px;
                opacity:.50;
                line-height:1.45;
            ">
                선택 언어라고 확신할 때만 번역을 건너뜁니다.<br>
                애매하거나 알 수 없는 언어는 번역합니다.<br>
                실제 번역 결과 언어는 게임 설정을 따릅니다.
            </div>
        `;

        root.appendChild(panel);
        root.appendChild(button);
        document.body.appendChild(root);

        applySavedPosition();

        const language = panel.querySelector('[data-role="language"]');
        const status = panel.querySelector('[data-role="status"]');
        const count = panel.querySelector('[data-role="count"]');
        const debug = panel.querySelector('[data-role="debug"]');

        language.value = settings.language;

        button.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();

            if (suppressClick || dragged) {
                dragged = false;
                suppressClick = false;
                return;
            }

            state.enabled = !state.enabled;
            refreshButton();
            updatePanelStatus();
        });

        button.addEventListener('contextmenu', e => {
            e.preventDefault();
            e.stopPropagation();

            panel.style.display =
                panel.style.display === 'none'
                    ? 'block'
                    : 'none';
        });

        language.addEventListener('change', () => {
            settings.language = normalizeLanguage(language.value);
            saveSettings();

            // 선택 언어 변경 시 캐시를 비울 필요는 없지만,
            // 디버깅 시 혼동을 줄이기 위해 유지한 감지 캐시는 그대로 사용한다.
            refreshButton();
            updatePanelStatus();
        });

        debug.addEventListener('click', () => {
            debugCurrentScreen();
        });

        state.ui = {
            root,
            button,
            panel,
            language,
            status,
            count
        };

        state.uiResizeHandler = () => clampRootToViewport(root);
        window.addEventListener('resize', state.uiResizeHandler);

        refreshButton();
        updatePanelStatus();
    }

    function currentLanguageCode() {
        return LANGUAGE_CODE[settings.language] || '??';
    }

    function refreshButton() {
        const button = state.ui.button;
        if (!button) return;

        button.textContent = currentLanguageCode();

        if (!state.enabled) {
            button.style.background = 'rgba(45,45,45,.82)';
            button.style.borderColor = 'rgba(255,255,255,.28)';
            button.title = `${currentLanguageCode()} · 자동 번역 OFF`;
            return;
        }

        if (state.activeCount > 0) {
            button.style.background = 'rgba(190,120,18,.93)';
            button.style.borderColor = 'rgba(255,195,75,.82)';
            button.title = `${currentLanguageCode()} · ${state.activeCount}개 번역 처리 중`;
            return;
        }

        button.style.background = 'rgba(20,155,70,.93)';
        button.style.borderColor = 'rgba(90,255,145,.78)';
        button.title = `${currentLanguageCode()} · 자동 번역 ON`;
    }

    function updatePanelStatus(chatOpen = null) {
        if (!state.ui.status) return;

        if (!state.enabled) {
            state.ui.status.textContent = `OFF · ${currentLanguageCode()} 제외`;
        } else if (state.activeCount > 0) {
            state.ui.status.textContent = `처리 중 ${state.activeCount} · ${currentLanguageCode()} 제외`;
        } else if (chatOpen === false) {
            state.ui.status.textContent = `채팅창 닫힘 · ${currentLanguageCode()} 제외`;
        } else {
            state.ui.status.textContent = `ON · ${currentLanguageCode()} 제외`;
        }

        state.ui.count.textContent = String(state.translatedCount);
    }

    state.on = () => {
        state.enabled = true;
        refreshButton();
        updatePanelStatus();
    };

    state.off = () => {
        state.enabled = false;
        refreshButton();
        updatePanelStatus();
    };

    state.setLanguage = language => {
        const normalized = normalizeLanguage(language);

        if (!LANGUAGE_SET.has(normalized)) {
            console.warn('[TopWar Auto Translate] 지원하지 않는 언어:', language);
            return;
        }

        settings.language = normalized;
        saveSettings();

        if (state.ui.language) {
            state.ui.language.value = normalized;
        }

        refreshButton();
        updatePanelStatus();
    };

    state.destroy = () => {
        state.enabled = false;
        state.destroyed = true;

        try { state.ui.root?.remove(); } catch (_) {}

        if (window[APP_KEY] === state) delete window[APP_KEY];
    };

    async function waitForGame() {
        while (!state.destroyed) {
            try {
                if (
                    window.cc &&
                    cc.director &&
                    typeof cc.director.getScene === 'function' &&
                    cc.director.getScene()
                ) {
                    return true;
                }
            } catch (_) {}

            await sleep(CONFIG.waitForGameInterval);
        }

        return false;
    }

    async function boot() {
        const ready = await waitForGame();

        if (!ready || state.destroyed) return;

        state.started = true;
        // The integrated panel owns the controls and drag positioning.
        scheduler();

        console.log('[TopWar Auto Translate v1.2.6] loaded');
    }

    state.version = '1.2.6';
    state.getLanguage = () => settings.language;
    state.detectLanguage = detectLanguageConfidently;
    state.shouldExclude = shouldExcludeFromTranslation;
    state.hasTranslatableText = hasTranslatableText;
    boot();
    return state;
}
