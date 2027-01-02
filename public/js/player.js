/**
 * 호산나 찬양대 연습실 - 통합 미디어 플레이어
 * (YouTube IFrame API + HTML5 Audio/Video 모두에서 곡 반복, 배속, A-B 구간 반복 지원)
 */
(function (global) {
    'use strict';

    const {
        PART_META,
        escapeHtml,
        sanitizeUrl,
        extractYouTubeVideoId,
        formatTime,
        getAvailableParts,
        getMediaForPart
    } = global.HosannaUtils;

    const PART_STORAGE_KEY = 'hosanna_selected_part';
    const LOOP_STORAGE_KEY = 'hosanna_track_loop';
    const MEDIA_TYPE_STORAGE_KEY = 'hosanna_selected_media_type';
    const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5];

    let currentSong = null;
    let currentPart = null;
    let currentMediaType = null;
    let currentMediaUrl = null;
    let currentMediaEl = null;

    let ytPlayer = null;
    let ytReady = false;
    let ytInitToken = 0;
    let ytProgressTimer = null;
    let isSeekingSlider = false;
    let lastKnownDuration = 0;

    let isTrackLooping = localStorage.getItem(LOOP_STORAGE_KEY) === 'true';
    let currentSpeed = 1;
    let loopA = null;
    let loopB = null;
    let isAbLooping = false;
    let abLoopTimer = null;

    function getCurrentTime() {
        if (currentMediaType === 'youtube') {
            if (ytPlayer && ytReady && typeof ytPlayer.getCurrentTime === 'function') {
                return ytPlayer.getCurrentTime() || 0;
            }
            return null;
        }
        if (currentMediaEl) {
            return currentMediaEl.currentTime || 0;
        }
        return null;
    }

    function getDuration() {
        if (currentMediaType === 'youtube') {
            if (ytPlayer && ytReady && typeof ytPlayer.getDuration === 'function') {
                const d = ytPlayer.getDuration();
                if (d && isFinite(d) && d > 0) {
                    lastKnownDuration = d;
                    return d;
                }
            }
            return lastKnownDuration || 0;
        }
        if (currentMediaEl && isFinite(currentMediaEl.duration)) {
            return currentMediaEl.duration || 0;
        }
        return 0;
    }

    function seekTo(sec) {
        if (currentMediaType === 'youtube') {
            if (ytPlayer && ytReady && typeof ytPlayer.seekTo === 'function') {
                ytPlayer.seekTo(sec, true);
                updateYtSeekUI(sec);
            }
        } else if (currentMediaEl) {
            currentMediaEl.currentTime = sec;
        }
    }

    function seekBy(deltaSec) {
        const cur = getCurrentTime();
        if (cur === null) return false;
        const dur = getDuration();
        let next = cur + deltaSec;
        if (next < 0) next = 0;
        if (dur > 0 && next > dur) next = dur;
        seekTo(next);
        return true;
    }

    function clearYtProgressTimer() {
        if (ytProgressTimer) {
            clearInterval(ytProgressTimer);
            ytProgressTimer = null;
        }
    }

    function updateYtPlayPauseUI(isPlaying) {
        const icon = document.getElementById('yt-play-pause-icon');
        if (icon) {
            icon.textContent = isPlaying ? 'pause' : 'play_arrow';
        }
    }

    function setYtTrackVisual(cur, dur) {
        const track = document.getElementById('yt-seek-track');
        const fill = document.getElementById('yt-seek-fill');
        const thumb = document.getElementById('yt-seek-thumb');
        const curEl = document.getElementById('yt-time-current');
        const durEl = document.getElementById('yt-time-duration');
        if (!track || !fill || !thumb || !curEl || !durEl) return;

        const safeDur = dur > 0 ? dur : 0;
        const safeCur = Math.max(0, safeDur > 0 ? Math.min(cur, safeDur) : 0);
        const pct = safeDur > 0 ? (safeCur / safeDur) * 100 : 0;

        fill.style.width = `${pct}%`;
        thumb.style.left = `${pct}%`;
        track.setAttribute('aria-valuemax', String(Math.round(safeDur || 100)));
        track.setAttribute('aria-valuenow', String(Math.round(safeCur)));
        curEl.textContent = formatTime(safeCur);
        durEl.textContent = safeDur > 0 ? formatTime(safeDur) : '0:00';
    }

    function updateYtSeekUI(overrideTime) {
        if (currentMediaType !== 'youtube' || isSeekingSlider) return;
        const dur = getDuration();
        const cur = typeof overrideTime === 'number' ? overrideTime : (getCurrentTime() || 0);
        setYtTrackVisual(cur, dur);
    }

    function startYtProgressTimer() {
        clearYtProgressTimer();
        ytProgressTimer = setInterval(() => {
            updateYtSeekUI();
        }, 250);
    }

    function resumePlayback() {
        if (currentMediaType === 'youtube') {
            if (ytPlayer && ytReady && typeof ytPlayer.playVideo === 'function') {
                ytPlayer.playVideo();
            }
        } else if (currentMediaEl) {
            currentMediaEl.play().catch(() => {});
        }
    }

    function applySpeed(speed) {
        currentSpeed = speed;
        if (currentMediaType === 'youtube') {
            if (ytPlayer && ytReady && typeof ytPlayer.setPlaybackRate === 'function') {
                try {
                    ytPlayer.setPlaybackRate(speed);
                } catch (e) {}
            }
        } else if (currentMediaEl) {
            currentMediaEl.playbackRate = speed;
        }
        updateSpeedUI();
    }

    function updateSpeedUI() {
        document.querySelectorAll('.speed-btn').forEach((btn) => {
            const val = parseFloat(btn.dataset.speed);
            btn.classList.toggle('is-active', val === currentSpeed);
        });
    }

    function updateTrackLoopUI() {
        const btn = document.getElementById('track-loop-toggle-btn');
        const label = document.getElementById('track-loop-toggle-label');
        if (!btn || !label) return;
        btn.classList.toggle('is-active', isTrackLooping);
        label.textContent = isTrackLooping ? '전체 반복 ON' : '전체 반복 OFF';
    }

    function toggleTrackLoop() {
        isTrackLooping = !isTrackLooping;
        localStorage.setItem(LOOP_STORAGE_KEY, isTrackLooping ? 'true' : 'false');
        updateTrackLoopUI();
        if (currentMediaEl) {
            currentMediaEl.loop = isTrackLooping;
        }
        if (currentMediaType === 'youtube' && ytPlayer && ytReady && typeof ytPlayer.setLoop === 'function') {
            try {
                ytPlayer.setLoop(isTrackLooping);
            } catch (e) {}
        }
    }

    function updateAbLoopUI() {
        const info = document.getElementById('loop-info');
        const toggleBtn = document.getElementById('toggle-loop-btn');
        const setABtn = document.getElementById('set-a-btn');
        const setBBtn = document.getElementById('set-b-btn');

        if (setABtn) {
            setABtn.textContent = loopA !== null ? `A ${formatTime(loopA)}` : 'A 지점';
            setABtn.classList.toggle('has-value', loopA !== null);
        }
        if (setBBtn) {
            setBBtn.textContent = loopB !== null ? `B ${formatTime(loopB)}` : 'B 지점';
            setBBtn.classList.toggle('has-value', loopB !== null);
        }
        if (toggleBtn) {
            toggleBtn.classList.toggle('is-active', isAbLooping);
            toggleBtn.textContent = isAbLooping ? '반복 중지' : '반복 시작';
        }
        if (info) {
            if (loopA === null && loopB === null) {
                info.classList.add('hidden');
            } else {
                info.classList.remove('hidden');
                info.textContent = `A: ${formatTime(loopA)}  →  B: ${formatTime(loopB)}${isAbLooping ? '  (구간 반복 중)' : ''}`;
            }
        }
    }

    function clearAbTimer() {
        if (abLoopTimer) {
            clearInterval(abLoopTimer);
            abLoopTimer = null;
        }
    }

    function resetAbLoop() {
        loopA = null;
        loopB = null;
        isAbLooping = false;
        clearAbTimer();
        updateAbLoopUI();
    }

    function setLoopPoint(point) {
        const time = getCurrentTime();
        if (time === null) {
            global.HosannaUtils.showToast('영상/음원이 준비된 후 설정해주세요.');
            return;
        }
        if (point === 'A') {
            loopA = time;
            if (loopB !== null && loopB <= loopA) {
                loopB = null;
                isAbLooping = false;
                clearAbTimer();
            }
        } else {
            loopB = time;
        }
        updateAbLoopUI();
    }

    function toggleAbLoop() {
        if (loopA === null || loopB === null) {
            global.HosannaUtils.showToast('A와 B 지점을 모두 설정해주세요.');
            return;
        }
        if (loopA >= loopB) {
            global.HosannaUtils.showToast('B 지점이 A 지점보다 뒤에 있어야 합니다.');
            return;
        }

        isAbLooping = !isAbLooping;
        clearAbTimer();

        if (isAbLooping) {
            seekTo(loopA);
            resumePlayback();
            abLoopTimer = setInterval(() => {
                const now = getCurrentTime();
                if (now !== null && now >= loopB) {
                    seekTo(loopA);
                }
            }, 200);
        }
        updateAbLoopUI();
    }

    function stop() {
        ytInitToken++;
        clearAbTimer();
        clearYtProgressTimer();
        isSeekingSlider = false;
        lastKnownDuration = 0;
        if (currentMediaEl) {
            try {
                currentMediaEl.pause();
                currentMediaEl.removeAttribute('src');
                currentMediaEl.load();
            } catch (e) {}
            currentMediaEl = null;
        }
        if (ytPlayer) {
            try {
                ytPlayer.destroy();
            } catch (e) {}
            ytPlayer = null;
            ytReady = false;
        }
        currentMediaType = null;
        currentMediaUrl = null;
        currentSpeed = 1;
        resetAbLoop();

        const mediaPlayer = document.getElementById('media-player');
        const container = document.getElementById('media-player-container');
        const seekBar = document.getElementById('yt-seek-bar');
        const controls = document.getElementById('custom-controls');
        if (mediaPlayer) mediaPlayer.innerHTML = '';
        if (seekBar) seekBar.classList.add('hidden');
        if (container) container.classList.add('hidden');
        if (controls) controls.classList.add('hidden');
    }

    function bindStaticControlEvents() {
        const trackBtn = document.getElementById('track-loop-toggle-btn');
        if (trackBtn) trackBtn.onclick = toggleTrackLoop;

        const setABtn = document.getElementById('set-a-btn');
        const setBBtn = document.getElementById('set-b-btn');
        const toggleBtn = document.getElementById('toggle-loop-btn');
        const clearBtn = document.getElementById('clear-loop-btn');
        if (setABtn) setABtn.onclick = () => setLoopPoint('A');
        if (setBBtn) setBBtn.onclick = () => setLoopPoint('B');
        if (toggleBtn) toggleBtn.onclick = toggleAbLoop;
        if (clearBtn) clearBtn.onclick = resetAbLoop;

        const ytRewindBtn = document.getElementById('yt-rewind-10-btn');
        const ytForwardBtn = document.getElementById('yt-forward-10-btn');
        const ytPlayPauseBtn = document.getElementById('yt-play-pause-btn');
        const ytSeekTrack = document.getElementById('yt-seek-track');
        if (ytRewindBtn) ytRewindBtn.onclick = () => seekBy(-10);
        if (ytForwardBtn) ytForwardBtn.onclick = () => seekBy(10);
        if (ytPlayPauseBtn) ytPlayPauseBtn.onclick = togglePlay;
        if (ytSeekTrack && !ytSeekTrack.dataset.bound) {
            ytSeekTrack.dataset.bound = '1';
            let pendingSeekSec = 0;

            const calcTargetSec = (clientX, clientY) => {
                const dur = getDuration();
                if (!dur || dur <= 0) return 0;
                const rect = ytSeekTrack.getBoundingClientRect();
                const isRotated = document.documentElement.classList.contains('force-landscape');
                // CSS rotate(90deg) 환경에서는 시각적 가로축이 물리적 clientY(top->bottom)에 해당함
                const ratio = isRotated
                    ? (rect.height > 0 ? (clientY - rect.top) / rect.height : 0)
                    : (rect.width > 0 ? (clientX - rect.left) / rect.width : 0);
                const clamped = Math.max(0, Math.min(1, ratio));
                return clamped * dur;
            };

            const previewAt = (clientX, clientY) => {
                const dur = getDuration();
                pendingSeekSec = calcTargetSec(clientX, clientY);
                setYtTrackVisual(pendingSeekSec, dur);
            };

            const onPointerDown = (e) => {
                if (e.button !== undefined && e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                isSeekingSlider = true;
                if (typeof ytSeekTrack.setPointerCapture === 'function' && e.pointerId !== undefined) {
                    try { ytSeekTrack.setPointerCapture(e.pointerId); } catch (err) {}
                }
                previewAt(e.clientX, e.clientY);
            };

            const onPointerMove = (e) => {
                if (!isSeekingSlider) return;
                e.preventDefault();
                e.stopPropagation();
                previewAt(e.clientX, e.clientY);
            };

            const onPointerUp = (e) => {
                if (!isSeekingSlider) return;
                e.preventDefault();
                e.stopPropagation();
                previewAt(e.clientX, e.clientY);
                isSeekingSlider = false;
                seekTo(pendingSeekSec);
            };

            if (window.PointerEvent) {
                ytSeekTrack.addEventListener('pointerdown', onPointerDown);
                ytSeekTrack.addEventListener('pointermove', onPointerMove);
                ytSeekTrack.addEventListener('pointerup', onPointerUp);
                ytSeekTrack.addEventListener('pointercancel', onPointerUp);
            } else {
                ytSeekTrack.addEventListener('touchstart', (e) => {
                    if (!e.touches || !e.touches[0]) return;
                    e.preventDefault();
                    e.stopPropagation();
                    isSeekingSlider = true;
                    previewAt(e.touches[0].clientX, e.touches[0].clientY);
                }, { passive: false });
                ytSeekTrack.addEventListener('touchmove', (e) => {
                    if (!isSeekingSlider || !e.touches || !e.touches[0]) return;
                    e.preventDefault();
                    e.stopPropagation();
                    previewAt(e.touches[0].clientX, e.touches[0].clientY);
                }, { passive: false });
                ytSeekTrack.addEventListener('touchend', (e) => {
                    if (!isSeekingSlider) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const t = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0] : null;
                    if (t) previewAt(t.clientX, t.clientY);
                    isSeekingSlider = false;
                    seekTo(pendingSeekSec);
                }, { passive: false });
            }
        }

        const speedContainer = document.getElementById('speed-buttons');
        if (speedContainer && !speedContainer.dataset.bound) {
            speedContainer.dataset.bound = '1';
            speedContainer.innerHTML = SPEED_OPTIONS.map((s) =>
                `<button type="button" class="pill-btn speed-btn${s === 1 ? ' is-active' : ''}" data-speed="${s}">${s}x</button>`
            ).join('');
            speedContainer.querySelectorAll('.speed-btn').forEach((btn) => {
                btn.onclick = () => applySpeed(parseFloat(btn.dataset.speed));
            });
        }
    }

    function disableYouTubeCaptions(player) {
        if (!player) return;
        try {
            if (typeof player.unloadModule === 'function') {
                player.unloadModule('captions');
                player.unloadModule('cc');
            }
            if (typeof player.setOption === 'function') {
                player.setOption('captions', 'track', {});
                player.setOption('cc', 'track', {});
            }
        } catch (err) {}
    }

    function playMedia(type, rawUrl, btnEl) {
        stop();

        const url = sanitizeUrl(rawUrl);
        if (!url) {
            global.HosannaUtils.showToast('유효하지 않은 미디어 링크입니다.');
            return;
        }

        currentMediaType = type;
        currentMediaUrl = url;
        localStorage.setItem(MEDIA_TYPE_STORAGE_KEY, type);

        document.querySelectorAll('#media-type-buttons .media-type-btn').forEach((b) => {
            b.classList.toggle('is-active', b === btnEl);
        });

        const container = document.getElementById('media-player-container');
        const mediaPlayer = document.getElementById('media-player');
        const mediaNameEl = document.getElementById('player-media-name');
        const customControls = document.getElementById('custom-controls');

        if (!container || !mediaPlayer) return;
        container.classList.remove('hidden');
        mediaPlayer.innerHTML = '';
        updateTrackLoopUI();
        updateSpeedUI();

        const partLabel = PART_META[currentPart] ? PART_META[currentPart].label : '';

        if (type === 'youtube') {
            if (mediaNameEl) mediaNameEl.textContent = `${partLabel} · 유튜브 영상`;
            const videoId = extractYouTubeVideoId(url);
            if (!videoId) {
                mediaPlayer.innerHTML = `
                    <div class="media-error-box">
                        <i class="material-icons">error_outline</i>
                        <p>유튜브 영상 ID를 찾을 수 없습니다.</p>
                        <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline">새 창에서 열기</a>
                    </div>
                `;
                if (customControls) customControls.classList.add('hidden');
                return;
            }

            const wrapper = document.createElement('div');
            wrapper.className = 'yt-aspect-box';
            const div = document.createElement('div');
            const playerId = 'yt-player-frame';
            div.id = playerId;
            wrapper.appendChild(div);
            mediaPlayer.appendChild(wrapper);

            // 모바일 브라우저용 유튜브 외부 열기 보조 링크
            const helper = document.createElement('div');
            helper.className = 'player-helper-row';
            helper.innerHTML = `<a href="https://youtu.be/${encodeURIComponent(videoId)}" target="_blank" rel="noopener noreferrer" class="player-ext-link"><i class="material-icons">open_in_new</i> 유튜브 앱으로 열기</a>`;
            mediaPlayer.appendChild(helper);

            if (customControls) customControls.classList.remove('hidden');
            const seekBar = document.getElementById('yt-seek-bar');
            if (seekBar) seekBar.classList.remove('hidden');
            updateYtPlayPauseUI(false);
            updateYtSeekUI(0);

            const myToken = ytInitToken;
            ytReady = false;

            const initYT = () => {
                if (myToken !== ytInitToken) return;
                if (typeof YT === 'undefined' || !YT.Player) {
                    setTimeout(initYT, 120);
                    return;
                }
                let captionsClearedOnStart = false;
                ytPlayer = new YT.Player(playerId, {
                    videoId: videoId,
                    playerVars: {
                        playsinline: 1,
                        rel: 0,
                        modestbranding: 1,
                        cc_load_policy: 0,
                        iv_load_policy: 3,
                        loop: isTrackLooping ? 1 : 0,
                        playlist: videoId
                    },
                    events: {
                        onReady: function (e) {
                            if (myToken !== ytInitToken) return;
                            ytReady = true;
                            disableYouTubeCaptions(e.target);
                            if (currentSpeed !== 1) {
                                try { e.target.setPlaybackRate(currentSpeed); } catch (err) {}
                            }
                            startYtProgressTimer();
                            updateYtSeekUI();
                            try { e.target.playVideo(); } catch (err) {}
                        },
                        onApiChange: function (e) {
                            if (myToken !== ytInitToken) return;
                            if (!captionsClearedOnStart) {
                                disableYouTubeCaptions(e.target);
                            }
                        },
                        onStateChange: function (e) {
                            if (myToken !== ytInitToken) return;
                            if (typeof YT !== 'undefined' && YT.PlayerState) {
                                updateYtPlayPauseUI(e.data === YT.PlayerState.PLAYING);
                            }
                            updateYtSeekUI();
                            if (e.data === YT.PlayerState.PLAYING && !captionsClearedOnStart) {
                                captionsClearedOnStart = true;
                                disableYouTubeCaptions(e.target);
                                setTimeout(() => {
                                    if (myToken === ytInitToken && ytPlayer) {
                                        disableYouTubeCaptions(ytPlayer);
                                    }
                                }, 300);
                            }
                            if (e.data === YT.PlayerState.ENDED && isTrackLooping && !isAbLooping) {
                                e.target.seekTo(0, true);
                                e.target.playVideo();
                            }
                        },
                        onError: function () {
                            if (myToken !== ytInitToken) return;
                            global.HosannaUtils.showToast('유튜브 재생이 제한된 영상입니다. "유튜브 앱으로 열기"를 이용해주세요.', 3500);
                        }
                    }
                });
            };
            initYT();
        } else if (type === 'mp3' || type === 'audio') {
            if (mediaNameEl) mediaNameEl.textContent = `${partLabel} · MP3 음원`;

            const wrap = document.createElement('div');
            wrap.className = 'audio-box';

            const audio = document.createElement('audio');
            audio.controls = true;
            audio.preload = 'metadata';
            audio.loop = isTrackLooping;
            audio.src = url;
            audio.setAttribute('playsinline', '');
            wrap.appendChild(audio);

            const errorBox = document.createElement('div');
            errorBox.className = 'media-error-box hidden';
            errorBox.innerHTML = `
                <i class="material-icons">volume_off</i>
                <p>이 브라우저에서 바로 재생할 수 없는 음원 링크일 수 있습니다.</p>
                <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">새 창에서 음원 열기</a>
            `;
            wrap.appendChild(errorBox);

            const helper = document.createElement('div');
            helper.className = 'player-helper-row';
            helper.innerHTML = `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="player-ext-link"><i class="material-icons">open_in_new</i> 음원 직접 열기 / 다운로드</a>`;
            wrap.appendChild(helper);

            audio.onerror = () => {
                if (audio.src && audio.src !== window.location.href) {
                    errorBox.classList.remove('hidden');
                }
            };

            mediaPlayer.appendChild(wrap);
            currentMediaEl = audio;
            if (customControls) customControls.classList.remove('hidden');
            audio.play().catch(() => {});
        } else if (type === 'video') {
            if (mediaNameEl) mediaNameEl.textContent = `${partLabel} · 비디오`;

            const video = document.createElement('video');
            video.controls = true;
            video.preload = 'metadata';
            video.playsInline = true;
            video.loop = isTrackLooping;
            video.src = url;
            video.className = 'native-video';
            mediaPlayer.appendChild(video);

            currentMediaEl = video;
            if (customControls) customControls.classList.remove('hidden');
            video.play().catch(() => {});
        }
    }

    function renderMediaTypeButtons(partKey) {
        const container = document.getElementById('media-type-buttons');
        if (!container) return;
        container.innerHTML = '';

        const mediaObj = getMediaForPart(currentSong, partKey);
        if (!mediaObj) return;

        const buttons = [];
        if (mediaObj.youtube) {
            buttons.push({
                type: 'youtube',
                label: '유튜브 영상',
                icon: 'play_circle',
                url: mediaObj.youtube
            });
        }
        const mp3Url = mediaObj.mp3 || mediaObj.audio;
        if (mp3Url) {
            buttons.push({
                type: 'mp3',
                label: 'MP3 음원',
                icon: 'headphones',
                url: mp3Url
            });
        }
        if (mediaObj.video && !mediaObj.youtube) {
            buttons.push({
                type: 'video',
                label: '비디오',
                icon: 'videocam',
                url: mediaObj.video
            });
        }

        if (buttons.length === 0) return;

        const preferred = localStorage.getItem(MEDIA_TYPE_STORAGE_KEY);
        let defaultIdx = buttons.findIndex((b) => b.type === preferred);
        if (defaultIdx === -1) defaultIdx = 0;

        buttons.forEach((item, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `media-type-btn${idx === defaultIdx ? ' is-active' : ''}`;
            btn.innerHTML = `<i class="material-icons">${item.icon}</i><span>${item.label}</span>`;
            btn.onclick = () => playMedia(item.type, item.url, btn);
            container.appendChild(btn);
        });

        const initial = buttons[defaultIdx];
        playMedia(initial.type, initial.url, container.children[defaultIdx]);
    }

    function loadSong(song) {
        bindStaticControlEvents();
        stop();
        currentSong = song;

        const partChips = document.getElementById('part-chips');
        const mediaTypeBtns = document.getElementById('media-type-buttons');
        const emptyMsg = document.getElementById('detail-empty-msg');

        if (!partChips || !mediaTypeBtns) return;
        partChips.innerHTML = '';
        mediaTypeBtns.innerHTML = '';

        const available = getAvailableParts(song);
        if (available.length === 0) {
            if (emptyMsg) emptyMsg.classList.remove('hidden');
            return;
        }
        if (emptyMsg) emptyMsg.classList.add('hidden');

        let selected = localStorage.getItem(PART_STORAGE_KEY) || 'soprano';
        if (!available.includes(selected)) {
            selected = available[0];
        }
        currentPart = selected;

        available.forEach((pKey) => {
            const meta = PART_META[pKey] || { label: pKey, short: pKey };
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = `part-chip${pKey === selected ? ' is-active' : ''}`;
            chip.dataset.part = pKey;
            chip.innerHTML = pKey === 'full'
                ? `<span class="chip-full">${meta.short}</span>`
                : `<span class="chip-short">${meta.short}</span><span class="chip-label">${meta.label}</span>`;
            chip.onclick = () => {
                if (currentPart === pKey) return;
                currentPart = pKey;
                localStorage.setItem(PART_STORAGE_KEY, pKey);
                partChips.querySelectorAll('.part-chip').forEach((c) => {
                    c.classList.toggle('is-active', c.dataset.part === pKey);
                });
                renderMediaTypeButtons(pKey);
            };
            partChips.appendChild(chip);
        });

        renderMediaTypeButtons(selected);
    }

    function togglePlay() {
        if (ytPlayer && ytReady && typeof ytPlayer.getPlayerState === 'function') {
            const st = ytPlayer.getPlayerState();
            if (typeof YT !== 'undefined' && YT.PlayerState && st === YT.PlayerState.PLAYING) {
                ytPlayer.pauseVideo();
            } else {
                ytPlayer.playVideo();
            }
            return true;
        }
        if (currentMediaEl) {
            if (currentMediaEl.paused) {
                currentMediaEl.play().catch(() => {});
            } else {
                currentMediaEl.pause();
            }
            return true;
        }
        return false;
    }

    global.HosannaPlayer = {
        loadSong,
        stop,
        togglePlay,
        seekBy,
        seekTo
    };
})(window);
