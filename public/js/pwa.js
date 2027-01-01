/**
 * PWA 서비스 워커 등록 및 홈 화면 설치 / 인앱·모바일 브라우저 안내
 */
(function () {
    'use strict';

    const DISMISS_KEY = 'hosanna_pwa_banner_dismissed_at';
    const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7일

    let deferredPrompt = null;
    let promptReadyCallback = null;

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/sw.js').catch(() => {});
        });
    }

    // 페이지 로드 초기에도 이벤트를 놓치지 않도록 최상위에서 수신
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        if (typeof promptReadyCallback === 'function') {
            promptReadyCallback(e);
        }
    });

    function isStandalone() {
        return (
            window.matchMedia('(display-mode: standalone)').matches ||
            window.navigator.standalone === true
        );
    }

    function isDismissedRecently() {
        try {
            const raw = localStorage.getItem(DISMISS_KEY);
            if (!raw) return false;
            const ts = Number(raw);
            return Number.isFinite(ts) && (Date.now() - ts) < DISMISS_TTL_MS;
        } catch {
            return false;
        }
    }

    function saveDismiss() {
        try {
            localStorage.setItem(DISMISS_KEY, String(Date.now()));
        } catch {
            // ignore storage errors
        }
    }

    function detectEnvironment() {
        const ua = navigator.userAgent || '';
        const isIOS = /iPhone|iPad|iPod/i.test(ua);
        const isAndroid = /Android/i.test(ua);
        const isKakao = /KAKAOTALK/i.test(ua);
        const isOtherInApp = /NAVER|Line|FBAN|FBAV|Instagram/i.test(ua);
        const isSamsung = /SamsungBrowser/i.test(ua);
        const isSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|KAKAOTALK|NAVER|Line/i.test(ua);
        return { isIOS, isAndroid, isKakao, isOtherInApp, isSamsung, isSafari };
    }

    function initInstallUI() {
        const banner = document.getElementById('pwa-install-banner');
        const textEl = document.getElementById('pwa-install-text');
        const actionsWrap = document.getElementById('pwa-banner-actions');
        const actionBtn = document.getElementById('pwa-install-action-btn');
        const closeBtn = document.getElementById('pwa-install-close-btn');
        const headerInstallBtn = document.getElementById('pwa-header-install-btn');
        const iosModal = document.getElementById('ios-install-modal');
        const iosCloseBtn = document.getElementById('ios-install-close-btn');

        if (!banner || !textEl || !actionBtn || !closeBtn) return;

        // 이미 앱으로 실행 중이면 모든 설치 UI 숨김
        if (isStandalone()) return;

        const env = detectEnvironment();

        function openIosGuide() {
            if (iosModal) iosModal.classList.remove('hidden');
        }

        function closeIosGuide() {
            if (iosModal) iosModal.classList.add('hidden');
        }

        if (iosCloseBtn) {
            iosCloseBtn.addEventListener('click', closeIosGuide);
        }
        if (iosModal) {
            iosModal.addEventListener('click', (e) => {
                if (e.target === iosModal) closeIosGuide();
            });
        }

        function showBanner(message, buttonLabel, onAction, forceShow) {
            if (!forceShow && isDismissedRecently()) return;
            textEl.textContent = message;
            if (buttonLabel && onAction) {
                actionBtn.textContent = buttonLabel;
                actionBtn.classList.remove('hidden');
                if (actionsWrap) actionsWrap.classList.remove('hidden');
                actionBtn.onclick = onAction;
            } else {
                actionBtn.classList.add('hidden');
                if (actionsWrap) actionsWrap.classList.add('hidden');
                actionBtn.onclick = null;
            }
            banner.classList.remove('hidden');
        }

        async function triggerNativeInstall() {
            if (!deferredPrompt) return false;
            deferredPrompt.prompt();
            const choice = await deferredPrompt.userChoice.catch(() => null);
            deferredPrompt = null;
            if (choice && choice.outcome === 'accepted') {
                banner.classList.add('hidden');
                if (headerInstallBtn) headerInstallBtn.classList.add('hidden');
            }
            return true;
        }

        function showHeaderInstallButton(onClick) {
            if (!headerInstallBtn || isStandalone()) return;
            headerInstallBtn.classList.remove('hidden');
            headerInstallBtn.onclick = onClick;
        }

        function showNativeInstallPrompt() {
            if (isStandalone() || !deferredPrompt) return;
            showHeaderInstallButton(triggerNativeInstall);
            showBanner(
                '홈 화면에 앱을 설치하면 링크 없이 바로 연습실을 열 수 있어요.',
                '앱 설치하기',
                triggerNativeInstall
            );
        }

        closeBtn.addEventListener('click', () => {
            banner.classList.add('hidden');
            saveDismiss();
        });

        // 1. 카카오톡 / 인앱 브라우저 안내
        if (env.isKakao || env.isOtherInApp) {
            if (env.isKakao) {
                const openMsg = env.isIOS
                    ? '카카오톡 안에서는 앱 설치가 제한됩니다. 우측 하단 메뉴에서 "Safari로 열기" 후 홈 화면에 추가해 주세요.'
                    : '카카오톡 안에서는 앱 설치가 제한됩니다. "Chrome으로 열기" 후 홈 화면에 추가하면 앱처럼 쓸 수 있어요.';
                showBanner(
                    openMsg,
                    env.isAndroid ? '브라우저로 열기' : null,
                    env.isAndroid
                        ? () => {
                              const url = window.location.href;
                              window.location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url);
                          }
                        : null
                );
            } else {
                showBanner(
                    '기본 브라우저(Chrome 또는 Safari)로 열면 홈 화면에 앱처럼 설치할 수 있습니다.',
                    null,
                    null
                );
            }
            return;
        }

        // 2. 이미 수신된 beforeinstallprompt가 있으면 즉시 표시, 없으면 이후 수신 시 표시
        promptReadyCallback = showNativeInstallPrompt;
        if (deferredPrompt) {
            showNativeInstallPrompt();
        } else if (env.isSamsung) {
            const samsungMsg = '주소창의 설치 아이콘(↓) 또는 우측 하단 메뉴(≡) → "현재 페이지 추가" → "홈 화면"을 눌러 앱처럼 설치할 수 있어요.';
            showHeaderInstallButton(() => {
                if (deferredPrompt) {
                    triggerNativeInstall();
                } else {
                    showBanner(samsungMsg, null, null, true);
                }
            });
            showBanner(samsungMsg, null, null);
        } else if (env.isSafari) {
            // 3. 아이폰 Safari 안내 + 상시 아이콘 + 시각적 안내 모달
            showHeaderInstallButton(openIosGuide);
            showBanner(
                '홈 화면에 추가하면 카톡 링크 없이 앱처럼 바로 실행할 수 있어요.',
                '설치 방법 보기',
                openIosGuide
            );
        }

        window.addEventListener('appinstalled', () => {
            banner.classList.add('hidden');
            if (headerInstallBtn) headerInstallBtn.classList.add('hidden');
            deferredPrompt = null;
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initInstallUI);
    } else {
        initInstallUI();
    }
})();
