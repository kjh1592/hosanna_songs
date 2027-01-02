/**
 * 호산나 찬양대 연습실 - 관리자 패널
 * (공지·Show/Hide 설정, 주일 찬양 곡 CRUD, 칸타타 곡 CRUD, 기존 데이터 이관)
 */
(function (global) {
    'use strict';

    const U = global.HosannaUtils;
    const DB = global.HosannaDB;

    let getStateFn = null;
    let onCloseFn = null;
    let onBeforeOpenFn = null;

    let activeAdminTab = 'settings';
    let selectedWeekDate = null;
    let selectedCantataType = 'christmas';
    let editingSong = null; // { mode: 'weekly'|'easter'|'christmas', song: obj|null, serviceDate?: string }
    let pendingAfterUnlock = null;
    let currentAdminUser = null;

    function isUnlocked() {
        return !!currentAdminUser;
    }

    function updateAdminHeaderIdentity() {
        const emailEl = document.getElementById('admin-user-email');
        if (!emailEl) return;
        emailEl.textContent = currentAdminUser && currentAdminUser.email
            ? currentAdminUser.email
            : '';
        emailEl.classList.toggle('hidden', !emailEl.textContent);
    }

    function setLoginError(msg) {
        const errEl = document.getElementById('admin-login-error');
        if (!errEl) return;
        errEl.textContent = msg || '';
        errEl.classList.toggle('hidden', !msg);
    }

    function setLoginInfo(msg) {
        const infoEl = document.getElementById('admin-login-info');
        if (!infoEl) return;
        infoEl.textContent = msg || '';
        infoEl.classList.toggle('hidden', !msg);
    }

    function ensureUnlocked(callback) {
        if (isUnlocked()) {
            if (typeof callback === 'function') callback();
            return;
        }
        pendingAfterUnlock = typeof callback === 'function' ? callback : null;
        openPasswordDialog(true);
    }

    function openPasswordDialog(keepCallback) {
        if (!keepCallback) {
            pendingAfterUnlock = null;
        }
        if (isUnlocked()) {
            if (pendingAfterUnlock) {
                const cb = pendingAfterUnlock;
                pendingAfterUnlock = null;
                cb();
            } else {
                openOverlay();
            }
            return;
        }
        const modal = document.getElementById('password-modal');
        const emailInput = document.getElementById('admin-email-input');
        const pwInput = document.getElementById('admin-password-input');
        const pwToggleIcon = document.getElementById('pw-toggle-icon');
        if (!modal || !pwInput) return;

        pwInput.value = '';
        pwInput.type = 'password';
        if (pwToggleIcon) pwToggleIcon.textContent = 'visibility';
        setLoginError('');
        setLoginInfo('');

        if (!DB.isAuthConfigured()) {
            setLoginError('Firebase 인증 설정(apiKey)이 필요합니다. public/js/firebase.js를 확인해주세요.');
        }

        modal.classList.remove('hidden');
        setTimeout(() => {
            if (emailInput && !emailInput.value.trim()) {
                emailInput.focus();
            } else {
                pwInput.focus();
            }
        }, 60);
    }

    function closePasswordDialog() {
        pendingAfterUnlock = null;
        setLoginError('');
        setLoginInfo('');
        const modal = document.getElementById('password-modal');
        if (modal) modal.classList.add('hidden');
    }

    async function handlePasswordSubmit() {
        const emailInput = document.getElementById('admin-email-input');
        const pwInput = document.getElementById('admin-password-input');
        const btn = document.getElementById('pw-submit-btn');
        if (!emailInput || !pwInput || !btn) return;

        const email = emailInput.value.trim();
        const password = pwInput.value;
        setLoginError('');
        setLoginInfo('');

        if (!email) {
            setLoginError('이메일을 입력해주세요.');
            emailInput.focus();
            return;
        }
        if (!password) {
            setLoginError('비밀번호를 입력해주세요.');
            pwInput.focus();
            return;
        }

        btn.disabled = true;
        btn.textContent = '로그인 중...';
        try {
            const user = await DB.signInAdmin(email, password);
            currentAdminUser = user;
            updateAdminHeaderIdentity();
            const cb = pendingAfterUnlock;
            pendingAfterUnlock = null;
            closePasswordDialog();
            if (cb) {
                cb();
            } else {
                openOverlay();
            }
        } catch (err) {
            setLoginError(DB.mapAuthError(err));
            pwInput.select();
        } finally {
            btn.disabled = false;
            btn.textContent = '로그인';
        }
    }

    async function handlePasswordReset() {
        const emailInput = document.getElementById('admin-email-input');
        const resetBtn = document.getElementById('pw-reset-btn');
        if (!emailInput || !resetBtn) return;

        const email = emailInput.value.trim();
        setLoginError('');
        setLoginInfo('');

        if (!email) {
            setLoginError('비밀번호 재설정 메일을 받을 이메일을 입력해주세요.');
            emailInput.focus();
            return;
        }

        resetBtn.disabled = true;
        try {
            await DB.sendAdminPasswordReset(email);
            setLoginInfo('비밀번호 재설정 메일을 전송했습니다. 메일함을 확인해주세요.');
        } catch (err) {
            setLoginError(DB.mapAuthError(err));
        } finally {
            resetBtn.disabled = false;
        }
    }

    function openOverlay() {
        if (typeof onBeforeOpenFn === 'function') onBeforeOpenFn();
        const overlay = document.getElementById('admin-overlay');
        if (!overlay) return;
        if (!selectedWeekDate) {
            selectedWeekDate = U.getUpcomingSundays(1)[0].dateKey;
        }
        editingSong = null;
        updateAdminHeaderIdentity();
        overlay.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
        renderCurrentTab();
    }

    function closeOverlay(skipCallback) {
        const overlay = document.getElementById('admin-overlay');
        if (overlay) overlay.classList.add('hidden');
        document.body.style.overflow = '';
        editingSong = null;
        if (!skipCallback && typeof onCloseFn === 'function') {
            onCloseFn();
        }
    }

    async function lockAdmin() {
        try {
            await DB.signOutAdmin();
        } catch (err) {
            console.warn('Sign out warning:', err);
        }
        currentAdminUser = null;
        updateAdminHeaderIdentity();
        U.showToast('로그아웃되었습니다.');
        closeOverlay();
    }

    function refresh() {
        const overlay = document.getElementById('admin-overlay');
        if (!overlay || overlay.classList.contains('hidden')) return;
        // 사용자가 폼을 입력 중인 경우 덮어쓰지 않음
        if (editingSong) return;
        if (activeAdminTab === 'settings') return;
        renderCurrentTab();
    }

    function switchTab(tabName) {
        activeAdminTab = tabName;
        editingSong = null;
        document.querySelectorAll('.admin-tab').forEach((btn) => {
            btn.classList.toggle('is-active', btn.dataset.adminTab === tabName);
        });
        renderCurrentTab();
    }

    function renderCurrentTab() {
        const container = document.getElementById('admin-body-inner');
        if (!container) return;

        if (editingSong) {
            renderSongEditor(container);
            return;
        }

        if (activeAdminTab === 'settings') {
            renderSettingsTab(container);
        } else if (activeAdminTab === 'weekly') {
            renderWeeklyTab(container);
        } else if (activeAdminTab === 'cantata') {
            renderCantataTab(container);
        }
    }

    /* ==================== 1. 공지 · 설정 탭 ==================== */
    function renderSettingsTab(container) {
        const state = getStateFn();
        const cfg = state.config;
        const ann = cfg.announcements || {};
        const easter = cfg.cantatas.easter;
        const christmas = cfg.cantatas.christmas;

        container.innerHTML = `
            <div class="admin-section-card">
                <h3 class="admin-section-title">공지 사항 (카테고리별)</h3>
                <div class="field">
                    <label for="cfg-ann-weekly">주일 찬양 공지</label>
                    <textarea id="cfg-ann-weekly" class="textarea" rows="3" placeholder="주일 찬양 화면에 표시할 공지 내용">${U.escapeHtml(ann.weekly || '')}</textarea>
                </div>
                <div class="field">
                    <label for="cfg-ann-easter">부활절 칸타타 공지</label>
                    <textarea id="cfg-ann-easter" class="textarea" rows="3" placeholder="부활절 칸타타 화면에 표시할 공지 내용">${U.escapeHtml(ann.easter || '')}</textarea>
                </div>
                <div class="field">
                    <label for="cfg-ann-christmas">성탄절 칸타타 공지</label>
                    <textarea id="cfg-ann-christmas" class="textarea" rows="3" placeholder="성탄절 칸타타 화면에 표시할 공지 내용">${U.escapeHtml(ann.christmas || '')}</textarea>
                </div>
                <button id="save-announcement-btn" type="button" class="btn btn-primary btn-block">공지 저장</button>
            </div>

            <div class="admin-section-card">
                <h3 class="admin-section-title">칸타타 화면 표시 (Show / Hide)</h3>
                <div class="toggle-row">
                    <div>
                        <div class="toggle-row-title">부활절 칸타타</div>
                        <div class="toggle-row-sub">끄면 앱 하단 탭에서 숨겨집니다.</div>
                    </div>
                    <label class="switch">
                        <input id="cfg-show-easter" type="checkbox" ${cfg.showEaster ? 'checked' : ''}>
                        <span class="slider"></span>
                    </label>
                </div>
                <div class="toggle-row">
                    <div>
                        <div class="toggle-row-title">성탄절 칸타타</div>
                        <div class="toggle-row-sub">끄면 앱 하단 탭에서 숨겨집니다.</div>
                    </div>
                    <label class="switch">
                        <input id="cfg-show-christmas" type="checkbox" ${cfg.showChristmas ? 'checked' : ''}>
                        <span class="slider"></span>
                    </label>
                </div>
            </div>

            <div class="admin-section-card">
                <h3 class="admin-section-title">부활절 칸타타 정보</h3>
                <div class="field">
                    <label for="cfg-easter-title">제목</label>
                    <input id="cfg-easter-title" type="text" class="input" value="${U.escapeHtml(easter.title)}" placeholder="예: 부활절 칸타타">
                </div>
                <div class="field-row-2">
                    <div class="field">
                        <label for="cfg-easter-dday">D-Day 날짜</label>
                        <input id="cfg-easter-dday" type="date" class="input" value="${U.escapeHtml(easter.dDay || '')}">
                    </div>
                    <div class="field">
                        <label for="cfg-easter-src-label">원곡 표기 (선택)</label>
                        <input id="cfg-easter-src-label" type="text" class="input" value="${U.escapeHtml(easter.sourceLabel || '')}" placeholder="예: 작곡가명">
                    </div>
                </div>
                <div class="field">
                    <label for="cfg-easter-src-url">원곡 사이트 링크 (선택)</label>
                    <input id="cfg-easter-src-url" type="url" class="input" value="${U.escapeHtml(easter.sourceUrl || '')}" placeholder="https://...">
                </div>
            </div>

            <div class="admin-section-card">
                <h3 class="admin-section-title">성탄절 칸타타 정보</h3>
                <div class="field">
                    <label for="cfg-xmas-title">제목</label>
                    <input id="cfg-xmas-title" type="text" class="input" value="${U.escapeHtml(christmas.title)}" placeholder="예: 별을 따라 걷는 길">
                </div>
                <div class="field-row-2">
                    <div class="field">
                        <label for="cfg-xmas-dday">D-Day 날짜</label>
                        <input id="cfg-xmas-dday" type="date" class="input" value="${U.escapeHtml(christmas.dDay || '')}">
                    </div>
                    <div class="field">
                        <label for="cfg-xmas-src-label">원곡 표기 (선택)</label>
                        <input id="cfg-xmas-src-label" type="text" class="input" value="${U.escapeHtml(christmas.sourceLabel || '')}" placeholder="예: Written by 원사임">
                    </div>
                </div>
                <div class="field">
                    <label for="cfg-xmas-src-url">원곡 사이트 링크 (선택)</label>
                    <input id="cfg-xmas-src-url" type="url" class="input" value="${U.escapeHtml(christmas.sourceUrl || '')}" placeholder="https://...">
                </div>
                <button id="save-all-settings-btn" type="button" class="btn btn-primary btn-block">설정 전체 저장</button>
            </div>

            <div class="admin-section-card">
                <h3 class="admin-section-title">관리자 비밀번호 변경</h3>
                <p class="field-hint" style="margin-top:-6px;margin-bottom:10px;">
                    로그인 계정: <strong>${U.escapeHtml((currentAdminUser && currentAdminUser.email) || '')}</strong>
                </p>
                <div class="field">
                    <label for="cfg-current-pw">현재 비밀번호</label>
                    <input id="cfg-current-pw" type="password" class="input" autocomplete="current-password" placeholder="현재 비밀번호 입력">
                </div>
                <div class="field">
                    <label for="cfg-new-pw">새 비밀번호 (6자 이상)</label>
                    <input id="cfg-new-pw" type="password" class="input" autocomplete="new-password" placeholder="새 비밀번호 입력">
                </div>
                <div class="field">
                    <label for="cfg-confirm-pw">새 비밀번호 확인</label>
                    <input id="cfg-confirm-pw" type="password" class="input" autocomplete="new-password" placeholder="새 비밀번호 다시 입력">
                </div>
                <button id="save-pw-btn" type="button" class="btn btn-outline btn-block">비밀번호 변경</button>
            </div>
        `;

        const readAnnouncementsForm = () => ({
            weekly: document.getElementById('cfg-ann-weekly').value,
            easter: document.getElementById('cfg-ann-easter').value,
            christmas: document.getElementById('cfg-ann-christmas').value
        });

        document.getElementById('save-announcement-btn').onclick = async () => {
            try {
                await DB.saveAppConfig({
                    announcements: readAnnouncementsForm()
                });
                U.showToast('카테고리별 공지사항이 저장되었습니다.');
            } catch (err) {
                U.showToast('저장 실패: ' + err.message);
            }
        };

        // Show/Hide 스위치 즉시 저장
        const bindInstantToggle = (id, field) => {
            document.getElementById(id).onchange = async (e) => {
                try {
                    await DB.saveAppConfig({ [field]: e.target.checked });
                    U.showToast(e.target.checked ? '화면에 표시됩니다.' : '화면에서 숨겨집니다.');
                } catch (err) {
                    e.target.checked = !e.target.checked;
                    U.showToast('설정 변경 실패: ' + err.message);
                }
            };
        };
        bindInstantToggle('cfg-show-easter', 'showEaster');
        bindInstantToggle('cfg-show-christmas', 'showChristmas');

        document.getElementById('save-all-settings-btn').onclick = async () => {
            try {
                await DB.saveAppConfig({
                    announcements: readAnnouncementsForm(),
                    showEaster: document.getElementById('cfg-show-easter').checked,
                    showChristmas: document.getElementById('cfg-show-christmas').checked,
                    cantatas: {
                        easter: {
                            title: document.getElementById('cfg-easter-title').value.trim() || '부활절 칸타타',
                            dDay: document.getElementById('cfg-easter-dday').value,
                            sourceLabel: document.getElementById('cfg-easter-src-label').value.trim(),
                            sourceUrl: document.getElementById('cfg-easter-src-url').value.trim()
                        },
                        christmas: {
                            title: document.getElementById('cfg-xmas-title').value.trim() || '성탄절 칸타타',
                            dDay: document.getElementById('cfg-xmas-dday').value,
                            sourceLabel: document.getElementById('cfg-xmas-src-label').value.trim(),
                            sourceUrl: document.getElementById('cfg-xmas-src-url').value.trim()
                        }
                    }
                });
                U.showToast('설정이 모두 저장되었습니다.');
            } catch (err) {
                U.showToast('저장 실패: ' + err.message);
            }
        };

        document.getElementById('save-pw-btn').onclick = async () => {
            const currentPwEl = document.getElementById('cfg-current-pw');
            const newPwEl = document.getElementById('cfg-new-pw');
            const confirmPwEl = document.getElementById('cfg-confirm-pw');
            const btn = document.getElementById('save-pw-btn');

            const currentPw = currentPwEl.value;
            const newPw = newPwEl.value;
            const confirmPw = confirmPwEl.value;

            if (!currentPw) {
                U.showToast('현재 비밀번호를 입력해주세요.');
                currentPwEl.focus();
                return;
            }
            if (!newPw || newPw.length < 6) {
                U.showToast('새 비밀번호는 6자 이상으로 입력해주세요.');
                newPwEl.focus();
                return;
            }
            if (newPw !== confirmPw) {
                U.showToast('새 비밀번호가 서로 일치하지 않습니다.');
                confirmPwEl.focus();
                return;
            }

            btn.disabled = true;
            btn.textContent = '변경 중...';
            try {
                await DB.changeAdminPassword(currentPw, newPw);
                currentPwEl.value = '';
                newPwEl.value = '';
                confirmPwEl.value = '';
                U.showToast('관리자 비밀번호가 변경되었습니다.');
            } catch (err) {
                U.showToast(DB.mapAuthError(err));
            } finally {
                btn.disabled = false;
                btn.textContent = '비밀번호 변경';
            }
        };
    }

    /* ==================== 2. 주일 찬양 관리 탭 ==================== */
    function countMediaSummary(song) {
        const parts = U.getAvailableParts(song);
        if (parts.length === 0) return '링크 없음';
        let yt = 0;
        let mp3 = 0;
        parts.forEach((p) => {
            const m = U.getMediaForPart(song, p);
            if (m && m.youtube) yt++;
            if (m && (m.mp3 || m.audio)) mp3++;
        });
        const items = [`${parts.length}개 파트`];
        if (yt) items.push(`영상 ${yt}`);
        if (mp3) items.push(`음원 ${mp3}`);
        return items.join(' · ');
    }

    function buildDateOverviewGroups(weeklySongs) {
        const todayKey = U.getKstTodayKey();
        const byDate = new Map();
        weeklySongs.forEach((song) => {
            const dKey = song.serviceDate || '';
            if (!dKey) return;
            if (!byDate.has(dKey)) byDate.set(dKey, []);
            byDate.get(dKey).push(song);
        });

        const upcoming = [];
        const past = [];
        byDate.forEach((songs, dateKey) => {
            songs.sort((a, b) => (a.order || 0) - (b.order || 0));
            const entry = {
                dateKey,
                songs,
                worshipVideoCount: songs.filter((s) => !!s.worshipVideoUrl).length,
                label: U.getWeekRelativeLabel(dateKey)
            };
            if (dateKey >= todayKey) {
                upcoming.push(entry);
            } else {
                past.push(entry);
            }
        });

        upcoming.sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0));
        past.sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : 0));
        return { upcoming, past };
    }

    function renderDateOverviewItem(entry, isSelected) {
        const preview = entry.songs.map((s) => s.title).join(', ');
        const videoBadge = entry.worshipVideoCount > 0
            ? `<span class="meta-tag meta-tag--yt">예배영상 ${entry.worshipVideoCount}</span>`
            : '';
        return `
            <button type="button" class="admin-date-row${isSelected ? ' is-active' : ''}" data-jump-date="${U.escapeHtml(entry.dateKey)}">
                <div class="admin-date-row-main">
                    <div class="admin-date-row-top">
                        <span class="admin-date-label-badge">${U.escapeHtml(entry.label)}</span>
                        <span class="admin-date-text">${U.escapeHtml(U.formatServiceDate(entry.dateKey, true))}</span>
                        <span class="admin-date-count">${entry.songs.length}곡</span>
                        ${videoBadge}
                    </div>
                    <div class="admin-date-preview">${U.escapeHtml(preview)}</div>
                </div>
                <i class="material-icons admin-date-arrow">chevron_right</i>
            </button>
        `;
    }

    function renderWeeklyTab(container) {
        const state = getStateFn();
        const sundays = U.getUpcomingSundays(4);
        const parsed = U.parseDateKey(selectedWeekDate);
        const isNotSunday = parsed && parsed.getDay() !== 0;

        const songsForDate = state.weeklySongs
            .filter((s) => s.serviceDate === selectedWeekDate)
            .sort((a, b) => (a.order || 0) - (b.order || 0));

        const chipsHtml = sundays.map((s) => `
            <button type="button" class="quick-chip${selectedWeekDate === s.dateKey ? ' is-active' : ''}" data-date="${s.dateKey}">
                <div>${s.label}</div>
                <div style="font-weight:500;opacity:0.9;">${s.shortDate}</div>
            </button>
        `).join('');

        const warnHtml = isNotSunday ? `
            <div class="date-info-box">
                <span>평일/절기 날짜로도 자유롭게 미리 등록할 수 있습니다.</span>
                <button id="snap-sunday-btn" type="button" class="btn btn-sm btn-soft">가까운 주일로</button>
            </div>
        ` : '';

        const listHtml = songsForDate.length === 0
            ? `<div class="empty-state" style="padding:18px 8px;">이 날짜에 등록된 곡이 없습니다.<br>아래 버튼으로 찬양곡을 추가하세요.</div>`
            : songsForDate.map((song, idx) => {
                const videoBadge = song.worshipVideoUrl
                    ? ' <span class="meta-tag meta-tag--yt" style="vertical-align:middle;">예배영상</span>'
                    : '';
            const songbookMeta = song.songbook ? `${song.songbook} · ` : '';
                return `
                <div class="admin-song-row">
                    <div class="admin-song-info">
                        <div class="admin-song-title">${idx + 1}. ${U.escapeHtml(song.title)}${videoBadge}</div>
                        <div class="admin-song-meta">${U.escapeHtml(songbookMeta + countMediaSummary(song))}</div>
                    </div>
                    <div class="admin-song-actions">
                        <button type="button" class="mini-icon-btn" data-move="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="위로">
                            <i class="material-icons">arrow_upward</i>
                        </button>
                        <button type="button" class="mini-icon-btn" data-move="down" data-idx="${idx}" ${idx === songsForDate.length - 1 ? 'disabled' : ''} title="아래로">
                            <i class="material-icons">arrow_downward</i>
                        </button>
                        <button type="button" class="mini-icon-btn" data-edit="${U.escapeHtml(song.id)}" title="수정">
                            <i class="material-icons">edit</i>
                        </button>
                        <button type="button" class="mini-icon-btn mini-icon-btn--danger" data-del="${U.escapeHtml(song.id)}" title="삭제">
                            <i class="material-icons">delete</i>
                        </button>
                    </div>
                </div>
            `;
            }).join('');

        const { upcoming, past } = buildDateOverviewGroups(state.weeklySongs);
        const upcomingSongCount = upcoming.reduce((sum, e) => sum + e.songs.length, 0);
        const pastSongCount = past.reduce((sum, e) => sum + e.songs.length, 0);

        const upcomingHtml = upcoming.length === 0
            ? `<div class="field-hint" style="padding:6px 0;">미리 등록된 예정 일정이 없습니다.</div>`
            : upcoming.map((e) => renderDateOverviewItem(e, e.dateKey === selectedWeekDate)).join('');

        const pastHtml = past.length === 0
            ? `<div class="field-hint" style="padding:6px 0;">지난 찬양 기록이 없습니다.</div>`
            : past.map((e) => renderDateOverviewItem(e, e.dateKey === selectedWeekDate)).join('');

        const selectedIsPast = selectedWeekDate && selectedWeekDate < U.getKstTodayKey();

        container.innerHTML = `
            <div class="admin-section-card">
                <h3 class="admin-section-title">
                    <span>예배 날짜 선택</span>
                    <span class="field-hint" style="font-weight:500;">날짜·개수 제한 없음</span>
                </h3>
                <div class="week-quick-chips">${chipsHtml}</div>
                <div class="field" style="margin-bottom:0;">
                    <label for="admin-week-date-input">날짜 직접 선택 / 주 단위 이동</label>
                    <div class="date-stepper-row">
                        <button id="prev-week-btn" type="button" class="btn btn-soft btn-sm date-step-btn" title="1주 이전">
                            <i class="material-icons">chevron_left</i>
                            <span>-1주</span>
                        </button>
                        <input id="admin-week-date-input" type="date" class="input" value="${U.escapeHtml(selectedWeekDate)}">
                        <button id="next-week-btn" type="button" class="btn btn-soft btn-sm date-step-btn" title="1주 다음">
                            <span>+1주</span>
                            <i class="material-icons">chevron_right</i>
                        </button>
                    </div>
                </div>
                ${warnHtml}
            </div>

            <div class="admin-section-card">
                <h3 class="admin-section-title">
                    <span>${U.escapeHtml(U.formatServiceDate(selectedWeekDate, true))} 곡 (${songsForDate.length})</span>
                    <button id="add-weekly-song-btn" type="button" class="btn btn-primary btn-sm">
                        <i class="material-icons" style="font-size:18px;">add</i>
                        <span>곡 추가</span>
                    </button>
                </h3>
                ${listHtml}
            </div>

            <div class="admin-section-card">
                <h3 class="admin-section-title">
                    <span>등록된 예정 일정</span>
                    <span class="field-hint" style="font-weight:600;">${upcoming.length}개 날짜 · ${upcomingSongCount}곡</span>
                </h3>
                <p class="field-hint" style="margin-top:-6px;margin-bottom:10px;">날짜에 관계없이 미리 등록해 두면 이번주가 지날 때마다 자동으로 화면에 순서대로 표시됩니다.</p>
                <div class="admin-date-list">${upcomingHtml}</div>
            </div>

            <div class="admin-section-card">
                <details ${selectedIsPast ? 'open' : ''}>
                    <summary class="admin-details-summary">
                        <span>지난 찬양 일정 (예배 영상 관리)</span>
                        <span class="field-hint" style="font-weight:600;">${past.length}개 날짜 · ${pastSongCount}곡</span>
                    </summary>
                    <div class="admin-date-list" style="margin-top:10px;">${pastHtml}</div>
                </details>
            </div>
        `;

        container.querySelectorAll('.quick-chip').forEach((btn) => {
            btn.onclick = () => {
                selectedWeekDate = btn.dataset.date;
                renderWeeklyTab(container);
            };
        });

        container.querySelectorAll('[data-jump-date]').forEach((btn) => {
            btn.onclick = () => {
                selectedWeekDate = btn.dataset.jumpDate;
                renderWeeklyTab(container);
                const body = document.getElementById('admin-body');
                if (body) body.scrollTo({ top: 0, behavior: 'smooth' });
            };
        });

        const stepWeek = (deltaDays) => {
            const base = U.parseDateKey(selectedWeekDate) || U.getUpcomingSundays(1)[0].dateObj;
            selectedWeekDate = U.toDateKey(U.addDays(base, deltaDays));
            renderWeeklyTab(container);
        };
        document.getElementById('prev-week-btn').onclick = () => stepWeek(-7);
        document.getElementById('next-week-btn').onclick = () => stepWeek(7);

        document.getElementById('admin-week-date-input').onchange = (e) => {
            if (e.target.value) {
                selectedWeekDate = e.target.value;
                renderWeeklyTab(container);
            }
        };

        const snapBtn = document.getElementById('snap-sunday-btn');
        if (snapBtn) {
            snapBtn.onclick = () => {
                selectedWeekDate = U.getNearestSundayKey(selectedWeekDate);
                renderWeeklyTab(container);
            };
        }

        document.getElementById('add-weekly-song-btn').onclick = () => {
            const nextOrder = songsForDate.length > 0
                ? Math.max(...songsForDate.map((s) => s.order || 0)) + 1
                : 1;
            editingSong = {
                mode: 'weekly',
                serviceDate: selectedWeekDate,
                song: null,
                defaultOrder: nextOrder
            };
            renderSongEditor(container);
        };

        container.querySelectorAll('[data-edit]').forEach((btn) => {
            btn.onclick = () => {
                const song = songsForDate.find((s) => s.id === btn.dataset.edit);
                if (!song) return;
                editingSong = { mode: 'weekly', serviceDate: selectedWeekDate, song };
                renderSongEditor(container);
            };
        });

        container.querySelectorAll('[data-del]').forEach((btn) => {
            btn.onclick = async () => {
                const song = songsForDate.find((s) => s.id === btn.dataset.del);
                if (!song) return;
                if (!confirm(`"${song.title}" 곡을 삭제할까요?`)) return;
                try {
                    await DB.deleteWeeklySong(song.id);
                    U.showToast('삭제되었습니다.');
                } catch (err) {
                    U.showToast('삭제 실패: ' + err.message);
                }
            };
        });

        container.querySelectorAll('[data-move]').forEach((btn) => {
            btn.onclick = async () => {
                const idx = Number(btn.dataset.idx);
                const targetIdx = btn.dataset.move === 'up' ? idx - 1 : idx + 1;
                if (targetIdx < 0 || targetIdx >= songsForDate.length) return;
                try {
                    const reordered = songsForDate.slice();
                    const tmp = reordered[idx];
                    reordered[idx] = reordered[targetIdx];
                    reordered[targetIdx] = tmp;
                    const batch = DB.db.batch();
                    const col = DB.weeklySongsRef();
                    reordered.forEach((s, i) => {
                        batch.update(col.doc(s.id), { order: i + 1, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
                    });
                    await batch.commit();
                } catch (err) {
                    U.showToast('순서 변경 실패: ' + err.message);
                }
            };
        });
    }

    /* ==================== 3. 칸타타 곡 관리 탭 ==================== */
    function renderCantataTab(container) {
        const state = getStateFn();
        const isXmas = selectedCantataType === 'christmas';
        const list = isXmas ? state.cantatas.christmas : state.cantatas.easter;
        const needsMigration = isXmas && state.christmasFromLegacy;

        const migrationHtml = needsMigration ? `
            <div class="migration-banner">
                <div><strong>기존 성탄절 곡 데이터가 감지되었습니다.</strong><br>아래 버튼을 눌러 새 관리 구조로 1회 복사하면, 이후 앱에서 바로 수정/추가할 수 있습니다.</div>
                <button id="migrate-xmas-btn" type="button" class="btn btn-primary btn-sm">기존 성탄절 곡 가져오기</button>
            </div>
        ` : '';

        const listHtml = list.length === 0
            ? `<div class="empty-state" style="padding:18px 8px;">등록된 곡이 없습니다.<br>아래 버튼으로 곡을 추가하세요.</div>`
            : list.map((song, idx) => `
                <div class="admin-song-row">
                    <div class="admin-song-info">
                        <div class="admin-song-title">${U.escapeHtml(song.title)}</div>
                        <div class="admin-song-meta">${U.escapeHtml((song.songbook ? `${song.songbook} · ` : '') + countMediaSummary(song))}</div>
                    </div>
                    <div class="admin-song-actions">
                        <button type="button" class="mini-icon-btn" data-cmove="up" data-idx="${idx}" ${idx === 0 || needsMigration ? 'disabled' : ''} title="위로">
                            <i class="material-icons">arrow_upward</i>
                        </button>
                        <button type="button" class="mini-icon-btn" data-cmove="down" data-idx="${idx}" ${idx === list.length - 1 || needsMigration ? 'disabled' : ''} title="아래로">
                            <i class="material-icons">arrow_downward</i>
                        </button>
                        <button type="button" class="mini-icon-btn" data-cedit="${U.escapeHtml(song.id)}" title="수정" ${needsMigration ? 'disabled' : ''}>
                            <i class="material-icons">edit</i>
                        </button>
                        <button type="button" class="mini-icon-btn mini-icon-btn--danger" data-cdel="${U.escapeHtml(song.id)}" title="삭제" ${needsMigration ? 'disabled' : ''}>
                            <i class="material-icons">delete</i>
                        </button>
                    </div>
                </div>
            `).join('');

        container.innerHTML = `
            <div class="segment-row">
                <button type="button" class="segment-btn${!isXmas ? ' is-active' : ''}" data-cantata="easter">부활절 칸타타</button>
                <button type="button" class="segment-btn${isXmas ? ' is-active' : ''}" data-cantata="christmas">성탄절 칸타타</button>
            </div>
            ${migrationHtml}
            <div class="admin-section-card">
                <h3 class="admin-section-title">
                    <span>${isXmas ? '성탄절' : '부활절'} 곡 목록 (${list.length})</span>
                    <button id="add-cantata-song-btn" type="button" class="btn btn-primary btn-sm" ${needsMigration ? 'disabled title="먼저 기존 곡을 가져오세요"' : ''}>
                        <i class="material-icons" style="font-size:18px;">add</i>
                        <span>곡 추가</span>
                    </button>
                </h3>
                ${listHtml}
            </div>
        `;

        container.querySelectorAll('[data-cantata]').forEach((btn) => {
            btn.onclick = () => {
                selectedCantataType = btn.dataset.cantata;
                renderCantataTab(container);
            };
        });

        const migrateBtn = document.getElementById('migrate-xmas-btn');
        if (migrateBtn) {
            migrateBtn.onclick = async () => {
                migrateBtn.disabled = true;
                migrateBtn.textContent = '가져오는 중...';
                try {
                    const count = await DB.migrateLegacyChristmasSongs(list);
                    U.showToast(`${count}곡을 성공적으로 가져왔습니다!`);
                } catch (err) {
                    U.showToast('가져오기 실패: ' + err.message);
                    migrateBtn.disabled = false;
                    migrateBtn.textContent = '기존 성탄절 곡 가져오기';
                }
            };
        }

        document.getElementById('add-cantata-song-btn').onclick = () => {
            const nextOrder = list.length > 0
                ? Math.max(...list.map((s) => (typeof s.order === 'number' ? s.order : 0))) + 1
                : 0;
            editingSong = {
                mode: selectedCantataType,
                song: null,
                defaultOrder: nextOrder
            };
            renderSongEditor(container);
        };

        container.querySelectorAll('[data-cedit]').forEach((btn) => {
            btn.onclick = () => {
                const song = list.find((s) => s.id === btn.dataset.cedit);
                if (!song) return;
                editingSong = { mode: selectedCantataType, song };
                renderSongEditor(container);
            };
        });

        container.querySelectorAll('[data-cdel]').forEach((btn) => {
            btn.onclick = async () => {
                const song = list.find((s) => s.id === btn.dataset.cdel);
                if (!song) return;
                if (!confirm(`"${song.title}" 곡을 삭제할까요?`)) return;
                try {
                    await DB.deleteCantataSong(selectedCantataType, song.id);
                    U.showToast('삭제되었습니다.');
                } catch (err) {
                    U.showToast('삭제 실패: ' + err.message);
                }
            };
        });

        container.querySelectorAll('[data-cmove]').forEach((btn) => {
            btn.onclick = async () => {
                if (needsMigration) return;
                const idx = Number(btn.dataset.idx);
                const targetIdx = btn.dataset.cmove === 'up' ? idx - 1 : idx + 1;
                if (targetIdx < 0 || targetIdx >= list.length) return;
                try {
                    const reordered = list.slice();
                    const tmp = reordered[idx];
                    reordered[idx] = reordered[targetIdx];
                    reordered[targetIdx] = tmp;
                    const batch = DB.db.batch();
                    const col = DB.cantataSongsRef(selectedCantataType);
                    reordered.forEach((s, i) => {
                        batch.update(col.doc(s.id), { order: i, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
                    });
                    await batch.commit();
                } catch (err) {
                    U.showToast('순서 변경 실패: ' + err.message);
                }
            };
        });
    }

    /* ==================== 공통 곡 추가/수정 폼 ==================== */
    function renderSongEditor(container) {
        const ctx = editingSong;
        const isWeekly = ctx.mode === 'weekly';
        const song = ctx.song || {
            title: '',
            songbook: '',
            composer: '',
            order: typeof ctx.defaultOrder === 'number' ? ctx.defaultOrder : 1,
            serviceDate: ctx.serviceDate || selectedWeekDate,
            media: {}
        };

        const partsHtml = U.PART_ORDER.map((partKey, idx) => {
            const meta = U.PART_META[partKey];
            const entry = U.getMediaForPart(song, partKey) || {};
            const ytVal = entry.youtube || '';
            const mp3Val = entry.mp3 || entry.audio || '';
            const filled = !!(ytVal || mp3Val);
            return `
                <details class="part-form-card" ${idx === 0 || filled ? 'open' : ''}>
                    <summary>
                        <span>${meta.label}</span>
                        <span class="part-form-badge${filled ? ' filled' : ''}">${filled ? '등록됨' : '비어 있음'}</span>
                    </summary>
                    <div class="field">
                        <label for="part-yt-${partKey}">유튜브 링크</label>
                        <input id="part-yt-${partKey}" data-yt-part="${partKey}" type="url" class="input" value="${U.escapeHtml(ytVal)}" placeholder="https://youtu.be/... 또는 youtube.com/watch?v=...">
                        <span id="yt-status-${partKey}" class="yt-status"></span>
                    </div>
                    <div class="field" style="margin-bottom:0;">
                        <label for="part-mp3-${partKey}">MP3 음원 링크</label>
                        <input id="part-mp3-${partKey}" type="url" class="input" value="${U.escapeHtml(mp3Val)}" placeholder="https://...mp3 또는 /media/...">
                    </div>
                </details>
            `;
        }).join('');

        container.innerHTML = `
            <div class="admin-section-card">
                <div class="back-row" style="margin-bottom:10px;">
                    <button id="editor-cancel-btn" type="button" class="btn btn-soft btn-sm">
                        <i class="material-icons">arrow_back</i>
                        <span>취소</span>
                    </button>
                    <span class="detail-date-pill">${ctx.song ? '곡 수정' : '새 곡 추가'}</span>
                </div>

                ${isWeekly ? `
                <div class="field">
                    <label for="edit-service-date">예배 날짜</label>
                    <input id="edit-service-date" type="date" class="input" value="${U.escapeHtml(song.serviceDate || ctx.serviceDate)}">
                </div>` : ''}

                <div class="field">
                    <label for="edit-title">곡 제목 *</label>
                    <input id="edit-title" type="text" class="input" value="${U.escapeHtml(song.title)}" placeholder="예: 주님을 찬양하라">
                </div>

                <div class="field">
                    <label for="edit-songbook">찬양집 정보 (선택)</label>
                    <input id="edit-songbook" type="text" class="input" value="${U.escapeHtml(song.songbook || '')}" placeholder="예: 시온성가 12집 35쪽, 새찬송가 1장">
                </div>

                <div class="field-row-2">
                    <div class="field">
                        <label for="edit-composer">작곡 / 메모 (선택)</label>
                        <input id="edit-composer" type="text" class="input" value="${U.escapeHtml(song.composer || '')}" placeholder="예: 특송, 편곡자">
                    </div>
                    <div class="field">
                        <label for="edit-order">정렬 순서</label>
                        <input id="edit-order" type="number" class="input" value="${typeof song.order === 'number' ? song.order : 1}">
                    </div>
                </div>

                ${isWeekly ? `
                <div class="field" style="margin-bottom:0;">
                    <label for="edit-worship-video">예배 영상 링크 (선택 · 지난 찬양 보기에서 표시)</label>
                    <input id="edit-worship-video" type="url" class="input" value="${U.escapeHtml(song.worshipVideoUrl || '')}" placeholder="https://youtu.be/... 또는 https://...">
                    <span id="worship-video-status" class="yt-status"></span>
                </div>` : ''}
            </div>

            <div class="admin-section-card">
                <h3 class="admin-section-title">파트별 영상 · 음원 링크</h3>
                <p class="field-hint" style="margin-top:-6px;margin-bottom:10px;">비어 있는 파트는 연습 화면에서 자동으로 숨겨집니다. 유튜브 주소는 어떤 형식이든 자동 변환됩니다.</p>
                ${partsHtml}
                <button id="editor-save-btn" type="button" class="btn btn-primary btn-block" style="margin-top:8px;">저장하기</button>
            </div>
        `;

        // 유튜브 링크 실시간 검증
        U.PART_ORDER.forEach((partKey) => {
            const input = document.getElementById(`part-yt-${partKey}`);
            const status = document.getElementById(`yt-status-${partKey}`);
            const check = () => {
                const v = input.value.trim();
                if (!v) {
                    status.textContent = '';
                    status.className = 'yt-status';
                    return;
                }
                const id = U.extractYouTubeVideoId(v);
                if (id) {
                    status.textContent = `✓ 유튜브 ID 확인됨 (${id})`;
                    status.className = 'yt-status ok';
                } else {
                    status.textContent = '⚠ 올바른 유튜브 링크인지 확인해주세요.';
                    status.className = 'yt-status bad';
                }
            };
            input.addEventListener('input', check);
            check();
        });

        const worshipVideoInput = document.getElementById('edit-worship-video');
        if (worshipVideoInput) {
            const wvStatus = document.getElementById('worship-video-status');
            const checkWv = () => {
                const v = worshipVideoInput.value.trim();
                if (!v) {
                    wvStatus.textContent = '';
                    wvStatus.className = 'yt-status';
                    return;
                }
                const id = U.extractYouTubeVideoId(v);
                if (id) {
                    const start = U.extractYouTubeStartSeconds(v);
                    wvStatus.textContent = start > 0
                        ? `✓ 유튜브 ID 확인됨 (${id}, ${U.formatTime(start)}부터)`
                        : `✓ 유튜브 ID 확인됨 (${id})`;
                    wvStatus.className = 'yt-status ok';
                } else if (U.sanitizeUrl(v)) {
                    wvStatus.textContent = '✓ 일반 웹 링크로 연결됩니다.';
                    wvStatus.className = 'yt-status ok';
                } else {
                    wvStatus.textContent = '⚠ http:// 또는 https://로 시작하는 링크를 입력해주세요.';
                    wvStatus.className = 'yt-status bad';
                }
            };
            worshipVideoInput.addEventListener('input', checkWv);
            checkWv();
        }

        document.getElementById('editor-cancel-btn').onclick = () => {
            editingSong = null;
            renderCurrentTab();
        };

        document.getElementById('editor-save-btn').onclick = async () => {
            const title = document.getElementById('edit-title').value.trim();
            if (!title) {
                U.showToast('곡 제목을 입력해주세요.');
                document.getElementById('edit-title').focus();
                return;
            }

            const rawMedia = { full: {}, parts: {} };
            U.PART_ORDER.forEach((partKey) => {
                const yt = document.getElementById(`part-yt-${partKey}`).value.trim();
                const mp3 = document.getElementById(`part-mp3-${partKey}`).value.trim();
                if (partKey === 'full') {
                    rawMedia.full = { youtube: yt, mp3: mp3 };
                } else {
                    rawMedia.parts[partKey] = { youtube: yt, mp3: mp3 };
                }
            });

            const payload = {
                title,
                songbook: document.getElementById('edit-songbook').value.trim(),
                composer: document.getElementById('edit-composer').value.trim(),
                order: parseInt(document.getElementById('edit-order').value, 10) || 0,
                media: U.cleanMediaPayload(rawMedia)
            };

            const btn = document.getElementById('editor-save-btn');
            btn.disabled = true;
            btn.textContent = '저장 중...';

            try {
                if (isWeekly) {
                    const serviceDate = document.getElementById('edit-service-date').value;
                    if (!serviceDate) {
                        U.showToast('예배 날짜를 선택해주세요.');
                        btn.disabled = false;
                        btn.textContent = '저장하기';
                        return;
                    }
                    payload.serviceDate = serviceDate;
                    const wvEl = document.getElementById('edit-worship-video');
                    const wvRaw = wvEl ? wvEl.value.trim() : '';
                    if (wvRaw && !U.sanitizeUrl(wvRaw)) {
                        U.showToast('예배 영상 링크는 http:// 또는 https://로 시작해야 합니다.');
                        btn.disabled = false;
                        btn.textContent = '저장하기';
                        return;
                    }
                    payload.worshipVideoUrl = wvRaw;
                    selectedWeekDate = serviceDate;
                    await DB.saveWeeklySong(ctx.song ? ctx.song.id : null, payload);
                } else {
                    await DB.saveCantataSong(ctx.mode, ctx.song ? ctx.song.id : null, payload);
                }
                U.showToast('저장되었습니다.');
                editingSong = null;
                renderCurrentTab();
            } catch (err) {
                U.showToast('저장 실패: ' + err.message);
                btn.disabled = false;
                btn.textContent = '저장하기';
            }
        };
    }

    function init(options) {
        getStateFn = options.getState;
        onCloseFn = options.onClose;
        onBeforeOpenFn = options.onBeforeOpen;

        const pwCancel = document.getElementById('pw-cancel-btn');
        const pwSubmit = document.getElementById('pw-submit-btn');
        const pwReset = document.getElementById('pw-reset-btn');
        const pwToggle = document.getElementById('pw-toggle-btn');
        const pwToggleIcon = document.getElementById('pw-toggle-icon');
        const emailInput = document.getElementById('admin-email-input');
        const pwInput = document.getElementById('admin-password-input');
        const pwModal = document.getElementById('password-modal');

        if (pwCancel) pwCancel.onclick = closePasswordDialog;
        if (pwSubmit) pwSubmit.onclick = handlePasswordSubmit;
        if (pwReset) pwReset.onclick = handlePasswordReset;
        if (pwToggle && pwInput) {
            pwToggle.onclick = () => {
                const showing = pwInput.type === 'text';
                pwInput.type = showing ? 'password' : 'text';
                if (pwToggleIcon) pwToggleIcon.textContent = showing ? 'visibility' : 'visibility_off';
                pwToggle.setAttribute('aria-label', showing ? '비밀번호 표시' : '비밀번호 숨기기');
                pwInput.focus();
            };
        }
        if (emailInput) {
            emailInput.onkeydown = (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (pwInput && !pwInput.value) {
                        pwInput.focus();
                    } else {
                        handlePasswordSubmit();
                    }
                }
            };
        }
        if (pwInput) {
            pwInput.onkeydown = (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    handlePasswordSubmit();
                }
            };
        }
        if (pwModal) {
            pwModal.onclick = (e) => {
                if (e.target === pwModal) closePasswordDialog();
            };
        }

        // Firebase Auth 세션 복원 및 관리자 권한 재검증
        DB.onAuthStateChanged(async (user) => {
            if (!user) {
                currentAdminUser = null;
                updateAdminHeaderIdentity();
                return;
            }
            try {
                const allowed = await DB.checkAdminPermission(user);
                if (allowed) {
                    currentAdminUser = user;
                    updateAdminHeaderIdentity();
                } else {
                    currentAdminUser = null;
                    updateAdminHeaderIdentity();
                    await DB.signOutAdmin();
                }
            } catch (err) {
                console.warn('Admin session verify error:', err);
                currentAdminUser = null;
                updateAdminHeaderIdentity();
            }
        });

        const closeBtn = document.getElementById('admin-close-btn');
        const lockBtn = document.getElementById('admin-lock-btn');
        if (closeBtn) closeBtn.onclick = () => closeOverlay();
        if (lockBtn) lockBtn.onclick = lockAdmin;

        document.querySelectorAll('.admin-tab').forEach((btn) => {
            btn.onclick = () => switchTab(btn.dataset.adminTab);
        });
    }

    global.HosannaAdmin = {
        init,
        isUnlocked,
        ensureUnlocked,
        openPasswordDialog,
        closeOverlay,
        refresh
    };
})(window);
