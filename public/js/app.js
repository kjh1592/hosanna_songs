/**
 * 호산나 찬양대 연습실 - 메인 앱 컨트롤러
 * (카테고리 탭, 주일 찬양 자동 매핑, 지난 찬양 아카이브, 칸타타 공통 뷰, 히스토리 라우팅)
 */
(function () {
    'use strict';

    const U = window.HosannaUtils;
    const DB = window.HosannaDB;
    const Player = window.HosannaPlayer;
    const Admin = window.HosannaAdmin;

    const THEME_COLORS = {
        weekly: '#1E3A5F',
        easter: '#3D6B4F',
        christmas: '#B71C1C'
    };

    const state = {
        activeTab: 'weekly',        // 'weekly' | 'easter' | 'christmas'
        activeView: 'home',         // 'home' | 'archive' | 'detail'
        config: DB.mergeConfig(null),
        weeklySongs: [],
        cantatas: {
            easter: [],
            christmas: []
        },
        christmasFromLegacy: false,
        legacySongsCache: [],
        localFallbackCache: [],
        archiveQuery: '',
        detailContext: null         // { source: 'weekly'|'easter'|'christmas', songId, fromView }
    };

    const els = {};

    function cacheElements() {
        [
            'header-title', 'd-day-badge', 'admin-open-btn',
            'announcement-card', 'announcement-label', 'announcement-content',
            'weekly-view', 'weekly-cards-container', 'open-archive-btn', 'archive-count-label',
            'archive-view', 'archive-back-btn', 'archive-search-input', 'archive-list-container',
            'cantata-view', 'cantata-title', 'cantata-source-link', 'cantata-song-list', 'cantata-empty',
            'detail-view', 'detail-back-btn', 'detail-date-pill', 'detail-title', 'detail-composer',
            'bottom-nav', 'bottom-nav-inner', 'theme-color-meta'
        ].forEach((id) => {
            els[id] = document.getElementById(id);
        });
    }

    function getVisibleTabs() {
        const tabs = [{ key: 'weekly', label: '주일 찬양', icon: 'calendar_today' }];
        if (state.config.showEaster) {
            tabs.push({ key: 'easter', label: '부활절', icon: 'wb_sunny' });
        }
        if (state.config.showChristmas) {
            tabs.push({ key: 'christmas', label: '성탄절', icon: 'park' });
        }
        return tabs;
    }

    function applyThemeAndHeader() {
        const tab = state.activeTab;
        document.body.setAttribute('data-theme', tab);
        if (els['theme-color-meta']) {
            els['theme-color-meta'].setAttribute('content', THEME_COLORS[tab] || THEME_COLORS.weekly);
        }

        const cfg = state.config;
        if (tab === 'weekly') {
            els['header-title'].textContent = '호산나 찬양대 연습실';
            els['d-day-badge'].classList.add('hidden');
        } else {
            const c = cfg.cantatas[tab];
            els['header-title'].textContent = tab === 'christmas'
                ? '🎄 호산나 찬양대 연습실'
                : '호산나 찬양대 연습실';
            const dday = U.calcDDay(c && c.dDay);
            if (dday) {
                els['d-day-badge'].textContent = dday;
                els['d-day-badge'].classList.remove('hidden');
            } else {
                els['d-day-badge'].classList.add('hidden');
            }
        }
    }

    function renderBottomNav() {
        const tabs = getVisibleTabs();
        if (tabs.length <= 1) {
            els['bottom-nav'].classList.add('hidden');
            document.body.classList.add('no-bottom-nav');
            return;
        }
        els['bottom-nav'].classList.remove('hidden');
        document.body.classList.remove('no-bottom-nav');

        els['bottom-nav-inner'].innerHTML = tabs.map((t) => `
            <button type="button" class="nav-item${state.activeTab === t.key ? ' is-active' : ''}" data-tab="${t.key}">
                <i class="material-icons">${t.icon}</i>
                <span>${t.label}</span>
            </button>
        `).join('');

        els['bottom-nav-inner'].querySelectorAll('.nav-item').forEach((btn) => {
            btn.onclick = () => switchTab(btn.dataset.tab);
        });
    }

    function buildSongMetaTags(song) {
        const parts = U.getAvailableParts(song);
        let hasYt = false;
        let hasMp3 = false;
        parts.forEach((p) => {
            const m = U.getMediaForPart(song, p);
            if (m && m.youtube) hasYt = true;
            if (m && (m.mp3 || m.audio)) hasMp3 = true;
        });

        const tags = [];
        if (song.composer) {
            tags.push(`<span>${U.escapeHtml(song.composer)}</span>`);
        }
        if (parts.length > 0) {
            tags.push(`<span class="meta-tag">${parts.length}파트</span>`);
        }
        if (hasYt) {
            tags.push('<span class="meta-tag meta-tag--yt">영상</span>');
        }
        if (hasMp3) {
            tags.push('<span class="meta-tag meta-tag--mp3">MP3</span>');
        }
        return tags.join('');
    }

    function createSongItemEl(song, onClick) {
        const li = document.createElement('li');
        li.className = 'song-item';
        const meta = buildSongMetaTags(song);
        li.innerHTML = `
            <div class="song-item-icon">
                <i class="material-icons">music_note</i>
            </div>
            <div class="song-item-info">
                <div class="song-item-title">${U.escapeHtml(song.title)}</div>
                ${meta ? `<div class="song-item-meta">${meta}</div>` : ''}
            </div>
            <i class="material-icons song-item-arrow">chevron_right</i>
        `;
        li.onclick = onClick;
        return li;
    }

    function renderAnnouncement() {
        const labels = {
            weekly: '주일 찬양 공지',
            easter: '부활절 칸타타 공지',
            christmas: '성탄절 칸타타 공지'
        };
        const announcements = state.config.announcements || {};
        const text = announcements[state.activeTab] || '';
        if (els['announcement-label']) {
            els['announcement-label'].textContent = labels[state.activeTab] || '공지 사항';
        }
        els['announcement-content'].textContent = text || '등록된 공지사항이 없습니다.';
    }

    function renderWeeklyView() {
        const sundays = U.getUpcomingSundays(3);
        const container = els['weekly-cards-container'];
        container.innerHTML = '';

        sundays.forEach((sunday) => {
            const weekSongs = state.weeklySongs
                .filter((s) => s.serviceDate === sunday.dateKey)
                .sort((a, b) => (a.order || 0) - (b.order || 0));

            const card = document.createElement('section');
            card.className = `week-card${sunday.index === 0 ? ' week-card--current' : ''}`;
            card.innerHTML = `
                <div class="week-card-head">
                    <span class="week-badge">${sunday.label}</span>
                    <span class="week-date">${U.escapeHtml(sunday.displayDate)}</span>
                </div>
            `;

            if (weekSongs.length === 0) {
                const empty = document.createElement('p');
                empty.className = 'week-empty';
                empty.textContent = '등록된 연습 곡이 없습니다.';
                card.appendChild(empty);
            } else {
                const ul = document.createElement('ul');
                ul.className = 'song-list';
                weekSongs.forEach((song) => {
                    ul.appendChild(createSongItemEl(song, () => {
                        openDetail('weekly', song.id, 'home');
                    }));
                });
                card.appendChild(ul);
            }

            container.appendChild(card);
        });

        const thisSundayKey = sundays[0].dateKey;
        const pastCount = state.weeklySongs.filter((s) => s.serviceDate && s.serviceDate < thisSundayKey).length;
        els['archive-count-label'].textContent = pastCount > 0 ? `(${pastCount}곡)` : '';
    }

    function renderArchiveView() {
        const thisSundayKey = U.getUpcomingSundays(1)[0].dateKey;
        const q = (state.archiveQuery || '').trim().toLowerCase();

        const pastSongs = state.weeklySongs
            .filter((s) => s.serviceDate && s.serviceDate < thisSundayKey)
            .filter((s) => {
                if (!q) return true;
                return (s.title || '').toLowerCase().includes(q)
                    || (s.composer || '').toLowerCase().includes(q)
                    || (s.serviceDate || '').includes(q);
            })
            .sort((a, b) => {
                if (a.serviceDate !== b.serviceDate) {
                    return a.serviceDate < b.serviceDate ? 1 : -1;
                }
                return (a.order || 0) - (b.order || 0);
            });

        const container = els['archive-list-container'];
        container.innerHTML = '';

        if (pastSongs.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="material-icons">history</i>
                    <div>${q ? '검색 결과가 없습니다.' : '아직 지난 찬양 기록이 없습니다.'}</div>
                </div>
            `;
            return;
        }

        const groups = new Map();
        pastSongs.forEach((song) => {
            if (!groups.has(song.serviceDate)) groups.set(song.serviceDate, []);
            groups.get(song.serviceDate).push(song);
        });

        groups.forEach((songs, dateKey) => {
            const groupEl = document.createElement('div');
            groupEl.className = 'archive-group';
            const label = document.createElement('h3');
            label.className = 'archive-date-label';
            label.textContent = U.formatServiceDate(dateKey, true);
            groupEl.appendChild(label);

            const ul = document.createElement('ul');
            ul.className = 'song-list';
            songs.forEach((song) => {
                ul.appendChild(createSongItemEl(song, () => {
                    openDetail('weekly', song.id, 'archive');
                }));
            });
            groupEl.appendChild(ul);
            container.appendChild(groupEl);
        });
    }

    function renderCantataView(cantataType) {
        const meta = state.config.cantatas[cantataType];
        const songs = state.cantatas[cantataType] || [];

        els['cantata-title'].textContent = meta.title || (cantataType === 'easter' ? '부활절 칸타타' : '성탄절 칸타타');

        const srcUrl = U.sanitizeUrl(meta.sourceUrl);
        if (meta.sourceLabel && srcUrl) {
            els['cantata-source-link'].textContent = meta.sourceLabel;
            els['cantata-source-link'].href = srcUrl;
            els['cantata-source-link'].classList.remove('hidden');
        } else {
            els['cantata-source-link'].classList.add('hidden');
        }

        const ul = els['cantata-song-list'];
        ul.innerHTML = '';

        if (songs.length === 0) {
            els['cantata-empty'].classList.remove('hidden');
            return;
        }
        els['cantata-empty'].classList.add('hidden');

        songs.forEach((song) => {
            ul.appendChild(createSongItemEl(song, () => {
                openDetail(cantataType, song.id, 'home');
            }));
        });
    }

    function findSong(source, songId) {
        if (source === 'weekly') {
            return state.weeklySongs.find((s) => s.id === songId) || null;
        }
        return (state.cantatas[source] || []).find((s) => s.id === songId) || null;
    }

    function renderViews() {
        // 숨김 처리된 칸타타 탭에 있으면 주일 찬양으로 안전 복귀
        if (state.activeTab === 'easter' && !state.config.showEaster) {
            state.activeTab = 'weekly';
            state.activeView = 'home';
            Player.stop();
        }
        if (state.activeTab === 'christmas' && !state.config.showChristmas) {
            state.activeTab = 'weekly';
            state.activeView = 'home';
            Player.stop();
        }

        applyThemeAndHeader();
        renderBottomNav();
        renderAnnouncement();

        els['weekly-view'].classList.add('hidden');
        els['archive-view'].classList.add('hidden');
        els['cantata-view'].classList.add('hidden');
        els['detail-view'].classList.add('hidden');
        els['announcement-card'].classList.toggle('hidden', state.activeView !== 'home');

        if (state.activeView === 'home') {
            if (state.activeTab === 'weekly') {
                els['weekly-view'].classList.remove('hidden');
                renderWeeklyView();
            } else {
                els['cantata-view'].classList.remove('hidden');
                renderCantataView(state.activeTab);
            }
        } else if (state.activeView === 'archive') {
            els['archive-view'].classList.remove('hidden');
            renderArchiveView();
        } else if (state.activeView === 'detail' && state.detailContext) {
            const song = findSong(state.detailContext.source, state.detailContext.songId);
            if (!song) {
                state.activeView = 'home';
                Player.stop();
                renderViews();
                return;
            }
            els['detail-view'].classList.remove('hidden');
            els['detail-title'].textContent = song.title;

            if (song.composer) {
                els['detail-composer'].textContent = song.composer;
                els['detail-composer'].classList.remove('hidden');
            } else {
                els['detail-composer'].classList.add('hidden');
            }

            if (state.detailContext.source === 'weekly' && song.serviceDate) {
                els['detail-date-pill'].textContent = U.formatServiceDate(song.serviceDate);
                els['detail-date-pill'].classList.remove('hidden');
            } else {
                els['detail-date-pill'].classList.add('hidden');
            }
        }
    }

    function pushHistory(stateObj) {
        history.pushState(stateObj, document.title);
    }

    function switchTab(tabKey, fromPopState) {
        Player.stop();
        state.activeTab = tabKey;
        state.activeView = 'home';
        state.detailContext = null;
        renderViews();
        window.scrollTo({ top: 0, behavior: 'auto' });
        if (!fromPopState) {
            history.replaceState({ view: 'home', tab: tabKey }, document.title);
        }
    }

    function openArchive(fromPopState) {
        Player.stop();
        state.activeTab = 'weekly';
        state.activeView = 'archive';
        renderViews();
        window.scrollTo({ top: 0, behavior: 'auto' });
        if (!fromPopState) {
            pushHistory({ view: 'archive', tab: 'weekly' });
        }
    }

    function openDetail(source, songId, fromView, fromPopState) {
        const song = findSong(source, songId);
        if (!song) return;

        state.detailContext = { source, songId, fromView: fromView || 'home' };
        state.activeView = 'detail';
        renderViews();
        Player.loadSong(song);
        window.scrollTo({ top: 0, behavior: 'auto' });

        if (!fromPopState) {
            const payload = { view: 'detail', tab: state.activeTab, source, songId, fromView: state.detailContext.fromView };
            if (history.state && history.state.view === 'detail') {
                history.replaceState(payload, song.title);
            } else {
                pushHistory(payload);
            }
        }
    }

    function goBackFromDetail() {
        if (history.state && history.state.view === 'detail') {
            history.back();
        } else {
            Player.stop();
            state.activeView = state.detailContext ? state.detailContext.fromView : 'home';
            renderViews();
        }
    }

    function goBackFromArchive() {
        if (history.state && history.state.view === 'archive') {
            history.back();
        } else {
            state.activeView = 'home';
            renderViews();
        }
    }

    /* ==================== Firestore 실시간 구독 ==================== */
    function resolveChristmasSongs(subcolSongs) {
        if (subcolSongs.length > 0) {
            state.cantatas.christmas = subcolSongs;
            state.christmasFromLegacy = false;
        } else if (state.legacySongsCache.length > 0) {
            state.cantatas.christmas = state.legacySongsCache;
            state.christmasFromLegacy = true;
        } else {
            state.cantatas.christmas = state.localFallbackCache;
            state.christmasFromLegacy = true;
        }
    }

    function fetchLocalFallback() {
        fetch('/song_data.json')
            .then((res) => res.json())
            .then((data) => {
                if (Array.isArray(data)) {
                    state.localFallbackCache = data;
                    if (state.cantatas.christmas.length === 0) {
                        resolveChristmasSongs([]);
                        renderViews();
                        Admin.refresh();
                    }
                }
            })
            .catch(() => {});
    }

    function setupSubscriptions() {
        const db = DB.db;
        if (!db) {
            fetchLocalFallback();
            return;
        }

        // 1. 전역 설정 (공지, Show/Hide, 칸타타 메타)
        let hasAppConfig = false;
        DB.configDocRef().onSnapshot((doc) => {
            if (doc.exists) {
                hasAppConfig = true;
                state.config = DB.mergeConfig(doc.data());
                renderViews();
            }
        }, (err) => console.warn('config/app listen error:', err));

        // 기존 공지사항 문서 폴백 (성탄절 칸타타 공지로 연결)
        DB.legacyAnnouncementRef().onSnapshot((doc) => {
            if (!hasAppConfig && doc.exists && doc.data() && typeof doc.data().content === 'string') {
                state.config = DB.mergeConfig({
                    ...state.config,
                    announcements: {
                        ...state.config.announcements,
                        christmas: doc.data().content
                    }
                });
                renderViews();
            }
        }, () => {});

        // 2. 주일 찬양 곡
        DB.weeklySongsRef().onSnapshot((snap) => {
            const list = [];
            snap.forEach((doc) => list.push({ id: doc.id, ...doc.data() }));
            state.weeklySongs = list;
            renderViews();
            Admin.refresh();
        }, (err) => console.warn('weeklySongs listen error:', err));

        // 3. 부활절 칸타타 곡
        DB.cantataSongsRef('easter').orderBy('order').onSnapshot((snap) => {
            const list = [];
            snap.forEach((doc) => list.push({ id: doc.id, ...doc.data() }));
            state.cantatas.easter = list;
            renderViews();
            Admin.refresh();
        }, (err) => console.warn('easter songs listen error:', err));

        // 4. 성탄절 칸타타 곡 (새 구조 우선, 비어있으면 기존 songs 컬렉션 -> song_data.json 폴백)
        let xmasSubcol = [];
        DB.cantataSongsRef('christmas').orderBy('order').onSnapshot((snap) => {
            xmasSubcol = [];
            snap.forEach((doc) => xmasSubcol.push({ id: doc.id, ...doc.data() }));
            resolveChristmasSongs(xmasSubcol);
            renderViews();
            Admin.refresh();
        }, (err) => {
            console.warn('christmas songs listen error:', err);
            fetchLocalFallback();
        });

        db.collection('songs').orderBy('order').onSnapshot((snap) => {
            state.legacySongsCache = [];
            snap.forEach((doc) => state.legacySongsCache.push({ id: doc.id, ...doc.data() }));
            if (xmasSubcol.length === 0) {
                resolveChristmasSongs([]);
                renderViews();
                Admin.refresh();
            }
        }, () => {
            if (xmasSubcol.length === 0) fetchLocalFallback();
        });
    }

    function bindEvents() {
        els['admin-open-btn'].onclick = () => Admin.openPasswordDialog();
        els['d-day-badge'].onclick = () => Admin.openPasswordDialog();
        els['d-day-badge'].onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                Admin.openPasswordDialog();
            }
        };
        els['open-archive-btn'].onclick = () => openArchive();
        els['archive-back-btn'].onclick = () => goBackFromArchive();
        els['detail-back-btn'].onclick = () => goBackFromDetail();

        els['archive-search-input'].oninput = (e) => {
            state.archiveQuery = e.target.value;
            renderArchiveView();
        };

        // 단일 popstate 핸들러
        window.addEventListener('popstate', (e) => {
            const st = e.state;
            if (!st) {
                Player.stop();
                state.activeView = 'home';
                renderViews();
                return;
            }
            if (st.tab) state.activeTab = st.tab;
            if (st.view === 'detail' && st.songId) {
                openDetail(st.source, st.songId, st.fromView || 'home', true);
            } else if (st.view === 'archive') {
                openArchive(true);
            } else {
                Player.stop();
                state.activeView = 'home';
                state.detailContext = null;
                renderViews();
            }
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        cacheElements();
        history.replaceState({ view: 'home', tab: 'weekly' }, document.title);

        Admin.init({
            getState: () => state,
            onBeforeOpen: () => Player.stop(),
            onClose: () => renderViews()
        });

        bindEvents();
        renderViews();
        fetchLocalFallback();
        setupSubscriptions();
    });
})();
