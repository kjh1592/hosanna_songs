/**
 * PWA 서비스 워커 등록 및 홈 화면 설치 / 인앱·모바일 브라우저 안내
 */
(function () {
    'use strict';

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

        function showBanner(message, buttonLabel, onAction) {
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

        // 닫기 버튼은 현재 화면에서만 숨김 (앱 설치 전까지는 다시 열면 표시)
        closeBtn.addEventListener('click', () => {
            banner.classList.add('hidden');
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
                    showBanner(samsungMsg, null, null);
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

    function initOrientationToggle() {
        const btn = document.getElementById('orientation-toggle-btn');
        const iconEl = document.getElementById('orientation-toggle-icon');
        const labelEl = document.getElementById('orientation-toggle-label');
        const mainEl = document.querySelector('.app-main');
        if (!btn) return;

        const env = detectEnvironment();
        const notify = (msg) => {
            if (window.HosannaUtils && typeof window.HosannaUtils.showToast === 'function') {
                window.HosannaUtils.showToast(msg, 2800);
            }
        };

        // CSS 90° 회전(force-landscape) 시 삼성 브라우저·크롬·인앱 브라우저 공통 .app-main 터치 스크롤 보정
        {
            let startX = 0;
            let lastX = 0;
            let isDragging = false;
            let virtualScrollTop = 0;

            document.addEventListener('touchstart', (e) => {
                if (!document.documentElement.classList.contains('force-landscape')) return;
                if (!e.touches || e.touches.length !== 1) {
                    isDragging = false;
                    return;
                }
                const target = e.target;
                if (target && target.closest && target.closest('input[type="range"], textarea, select, .yt-seek-track')) return;
                startX = e.touches[0].clientX;
                lastX = startX;
                isDragging = false;
                if (mainEl) {
                    virtualScrollTop = mainEl.scrollTop;
                }
            }, { passive: true });

            document.addEventListener('touchmove', (e) => {
                if (!document.documentElement.classList.contains('force-landscape')) return;
                if (!e.touches || e.touches.length !== 1) {
                    isDragging = false;
                    return;
                }
                const target = e.target;
                if (target && target.closest && target.closest('input[type="range"], textarea, select, .yt-seek-track')) return;

                const curX = e.touches[0].clientX;
                const dx = curX - lastX;
                if (!isDragging && Math.abs(curX - startX) > 6) {
                    isDragging = true;
                    if (mainEl) {
                        virtualScrollTop = mainEl.scrollTop;
                    }
                }
                if (isDragging && mainEl) {
                    if (e.cancelable) e.preventDefault();
                    const maxScroll = Math.max(0, mainEl.scrollHeight - mainEl.clientHeight);
                    virtualScrollTop = Math.max(0, Math.min(maxScroll, virtualScrollTop + dx * 1.3));
                    mainEl.scrollTop = virtualScrollTop;
                    lastX = curX;
                }
            }, { passive: false });
        }

        // 가로 모드 상세 화면에서 스크롤 시 상단 헤더를 일시 표시
        const headerEl = document.querySelector('.app-header');
        let headerHideTimer = null;
        const revealHeaderOnScroll = () => {
            if (!headerEl) return;
            if (!document.body.classList.contains('in-detail-view')) return;
            headerEl.classList.add('is-scroll-visible');
            if (headerHideTimer) clearTimeout(headerHideTimer);
            headerHideTimer = setTimeout(() => {
                headerEl.classList.remove('is-scroll-visible');
            }, 2500);
        };
        if (mainEl) {
            mainEl.addEventListener('scroll', revealHeaderOnScroll, { passive: true });
        }
        window.addEventListener('scroll', revealHeaderOnScroll, { passive: true });

        const mql = window.matchMedia('(orientation: landscape)');
        const isCssLandscape = () => document.documentElement.classList.contains('force-landscape');
        const updateButtonUI = () => {
            const isLandscape = mql.matches || isCssLandscape();
            const ariaLabel = isLandscape ? '세로 화면으로 전환' : '가로 화면으로 전환';
            btn.setAttribute('aria-label', ariaLabel);
            btn.setAttribute('title', ariaLabel);
            btn.classList.toggle('is-landscape', isLandscape);
            if (iconEl) {
                iconEl.textContent = isLandscape ? 'stay_current_landscape' : 'stay_current_portrait';
            }
            if (labelEl) {
                labelEl.textContent = isLandscape ? '가로' : '세로';
            }
        };
        updateButtonUI();
        if (typeof mql.addEventListener === 'function') {
            mql.addEventListener('change', () => {
                if (mql.matches && isCssLandscape()) {
                    document.documentElement.classList.remove('force-landscape');
                }
                updateButtonUI();
            });
        }

        btn.addEventListener('click', async () => {
            btn.blur();

            if (isCssLandscape()) {
                document.documentElement.classList.remove('force-landscape');
                updateButtonUI();
                notify('세로 모드로 전환했습니다.');
                return;
            }

            const target = mql.matches ? 'portrait' : 'landscape';

            // 전체 화면으로 강제 전환하지 않고 네이티브 회전(앱 모드 등)만 시도 후,
            // 지원되지 않으면 스마트폰 네비게이션이 유지되는 CSS 가로 회전 사용
            if (isStandalone() && screen.orientation && typeof screen.orientation.lock === 'function') {
                try {
                    await screen.orientation.lock(target);
                    updateButtonUI();
                    notify(target === 'landscape' ? '가로 모드로 전환했습니다.' : '세로 모드로 전환했습니다.');
                    return;
                } catch {
                    // 네이티브 회전 실패 시 CSS 가로 회전 폴백 사용
                }
            }

            if (target === 'landscape') {
                document.documentElement.classList.add('force-landscape');
                updateButtonUI();
                notify('가로 모드로 전환했습니다.');
            } else {
                notify('기기의 자동 회전으로 가로 상태입니다. 기기를 세로로 돌려주세요.');
            }
        });
    }

    function initFullscreenToggle() {
        const btn = document.getElementById('fullscreen-toggle-btn');
        const iconEl = document.getElementById('fullscreen-toggle-icon');
        if (!btn) return;

        const docEl = document.documentElement;
        const reqFs = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
        const exitFs = document.exitFullscreen || document.webkitExitFullscreen;
        if (typeof reqFs !== 'function' || isStandalone()) return;

        btn.classList.remove('hidden');

        const notify = (msg) => {
            if (window.HosannaUtils && typeof window.HosannaUtils.showToast === 'function') {
                window.HosannaUtils.showToast(msg, 2400);
            }
        };

        const getFsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
        const updateFsUI = () => {
            const isFs = Boolean(getFsEl());
            const label = isFs ? '기본 화면으로 복귀' : '전체 화면';
            btn.setAttribute('aria-label', label);
            btn.setAttribute('title', label);
            if (iconEl) {
                iconEl.textContent = isFs ? 'fullscreen_exit' : 'fullscreen';
            }
        };
        updateFsUI();

        document.addEventListener('fullscreenchange', updateFsUI);
        document.addEventListener('webkitfullscreenchange', updateFsUI);

        btn.addEventListener('click', async () => {
            btn.blur();
            try {
                if (getFsEl()) {
                    if (typeof exitFs === 'function') {
                        await exitFs.call(document);
                    }
                    updateFsUI();
                    notify('기본 화면으로 복귀했습니다.');
                } else {
                    await reqFs.call(docEl);
                    updateFsUI();
                    notify('전체 화면으로 전환했습니다.');
                }
            } catch {
                notify('이 브라우저에서는 전체 화면 전환을 지원하지 않습니다.');
            }
        });
    }

    function initAll() {
        initInstallUI();
        initOrientationToggle();
        initFullscreenToggle();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAll);
    } else {
        initAll();
    }
})();
