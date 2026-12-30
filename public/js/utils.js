/**
 * 호산나 찬양대 연습실 - 공통 유틸리티
 */
(function (global) {
    'use strict';

    const PART_ORDER = ['full', 'soprano', 'alto', 'tenor', 'bass'];

    const PART_META = {
        full:    { label: '합창 (전체)', short: '합창', icon: 'groups' },
        soprano: { label: '소프라노',    short: 'S',    icon: 'music_note' },
        alto:    { label: '알토',        short: 'A',    icon: 'music_note' },
        tenor:   { label: '테너',        short: 'T',    icon: 'music_note' },
        bass:    { label: '베이스',      short: 'B',    icon: 'music_note' }
    };

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function sanitizeUrl(url) {
        if (!url || typeof url !== 'string') return '';
        const trimmed = url.trim();
        if (!trimmed) return '';
        // 상대 경로(/media/...) 또는 http/https 허용
        if (trimmed.startsWith('/')) return trimmed;
        if (/^https?:\/\//i.test(trimmed)) return trimmed;
        return '';
    }

    function extractYouTubeVideoId(url) {
        if (!url || typeof url !== 'string') return '';
        const trimmed = url.trim();
        // 순수 11자리 ID 입력도 허용
        if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

        const patterns = [
            /youtu\.be\/([a-zA-Z0-9_-]{11})/,
            /\/embed\/([a-zA-Z0-9_-]{11})/,
            /\/shorts\/([a-zA-Z0-9_-]{11})/,
            /\/live\/([a-zA-Z0-9_-]{11})/,
            /[?&]v=([a-zA-Z0-9_-]{11})/
        ];
        for (const re of patterns) {
            const match = trimmed.match(re);
            if (match) return match[1];
        }
        return '';
    }

    function extractYouTubeStartSeconds(url) {
        if (!url || typeof url !== 'string') return 0;
        const m = url.match(/[?&](?:t|start)=([0-9hms]+)/i);
        if (!m) return 0;
        const raw = m[1].toLowerCase();
        if (/^\d+$/.test(raw)) return parseInt(raw, 10);
        let total = 0;
        const h = raw.match(/(\d+)h/);
        const min = raw.match(/(\d+)m/);
        const s = raw.match(/(\d+)s/);
        if (h) total += parseInt(h[1], 10) * 3600;
        if (min) total += parseInt(min[1], 10) * 60;
        if (s) total += parseInt(s[1], 10);
        return total;
    }

    function normalizeYouTubeUrl(url) {
        if (!url || typeof url !== 'string') return '';
        const trimmed = url.trim();
        if (!trimmed) return '';
        const id = extractYouTubeVideoId(trimmed);
        return id ? `https://www.youtube.com/embed/${id}` : trimmed;
    }

    function getKstNow() {
        // 한국 시간(UTC+9) 기준의 Date 컴포넌트 추출 (브라우저 로캘 파싱 편차 방지)
        const now = new Date();
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'Asia/Seoul',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        }).formatToParts(now);
        const map = {};
        parts.forEach((p) => { map[p.type] = Number(p.value); });
        const hour = map.hour === 24 ? 0 : map.hour;
        return new Date(map.year, map.month - 1, map.day, hour, map.minute, map.second);
    }

    function getKstTodayKey() {
        return toDateKey(getKstNow());
    }

    function toDateKey(dateObj) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function parseDateKey(dateStr) {
        if (!dateStr || typeof dateStr !== 'string') return null;
        const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
    }

    function addDays(dateObj, days) {
        const next = new Date(dateObj.getTime());
        next.setDate(next.getDate() + days);
        return next;
    }

    /**
     * KST 기준 이번주/다음주/다다음주/다다다음주 주일 날짜 반환
     * - 일요일이면 당일이 이번주 주일
     * - 월~토요일이면 다가오는 일요일이 이번주 주일
     */
    function getUpcomingSundays(count) {
        const n = count || 4;
        const today = getKstNow();
        today.setHours(0, 0, 0, 0);
        const day = today.getDay(); // 0: 일요일
        const diffToSunday = day === 0 ? 0 : 7 - day;
        const firstSunday = addDays(today, diffToSunday);
        const labels = ['이번주', '다음주', '다다음주', '다다다음주'];

        const result = [];
        for (let i = 0; i < n; i++) {
            const d = addDays(firstSunday, i * 7);
            result.push({
                index: i,
                label: labels[i] || `${i}주 뒤`,
                dateKey: toDateKey(d),
                dateObj: d,
                shortDate: `${d.getMonth() + 1}/${d.getDate()}`,
                displayDate: formatServiceDate(toDateKey(d))
            });
        }
        return result;
    }

    function formatShortMonthDay(dateStr) {
        const d = parseDateKey(dateStr);
        if (!d) return dateStr || '';
        const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
        return `${d.getMonth() + 1}/${d.getDate()}(${weekdays[d.getDay()]})`;
    }

    function getWeekRelativeLabel(dateStr) {
        const target = parseDateKey(dateStr);
        if (!target) return '';
        const today = getKstNow();
        today.setHours(0, 0, 0, 0);
        const todayKey = toDateKey(today);
        if (dateStr < todayKey) return '지난 찬양';
        const firstSunday = getUpcomingSundays(1)[0].dateObj;
        const targetSundayKey = getNearestSundayKey(dateStr);
        const targetSunday = parseDateKey(targetSundayKey);
        const diffWeeks = Math.round((targetSunday.getTime() - firstSunday.getTime()) / (7 * 24 * 60 * 60 * 1000));
        const labels = ['이번주', '다음주', '다다음주', '다다다음주'];
        if (diffWeeks >= 0 && diffWeeks < labels.length) return labels[diffWeeks];
        if (diffWeeks >= labels.length) return `${diffWeeks}주 뒤`;
        return '지난 찬양';
    }

    function formatServiceDate(dateStr, includeYear) {
        const d = parseDateKey(dateStr);
        if (!d) return dateStr || '';
        const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
        const dayLabel = d.getDay() === 0 ? '주일' : weekdays[d.getDay()];
        const currentYear = getKstNow().getFullYear();
        const prefix = (includeYear || d.getFullYear() !== currentYear)
            ? `${d.getFullYear()}년 `
            : '';
        return `${prefix}${d.getMonth() + 1}월 ${d.getDate()}일 (${dayLabel})`;
    }

    function getNearestSundayKey(dateStr) {
        const d = parseDateKey(dateStr);
        if (!d) return getUpcomingSundays(1)[0].dateKey;
        const day = d.getDay();
        const target = day === 0 ? d : addDays(d, 7 - day);
        return toDateKey(target);
    }

    function calcDDay(dateStr) {
        const target = parseDateKey(dateStr);
        if (!target) return null;
        const today = getKstNow();
        today.setHours(0, 0, 0, 0);
        const diffDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays > 0) return `D-${diffDays}`;
        if (diffDays === 0) return 'D-Day';
        return `D+${Math.abs(diffDays)}`;
    }

    function formatTime(seconds) {
        if (seconds === null || seconds === undefined || isNaN(seconds)) return '--:--';
        const total = Math.max(0, Math.floor(seconds));
        const mins = Math.floor(total / 60);
        const secs = total % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    function getMediaForPart(song, partKey) {
        if (!song || !song.media) return null;
        if (partKey === 'full') return song.media.full || null;
        if (song.media.parts && song.media.parts[partKey]) return song.media.parts[partKey];
        return null;
    }

    function getAvailableParts(song) {
        if (!song || !song.media) return [];
        const available = [];
        const hasAnyMedia = (m) => !!(m && (m.youtube || m.mp3 || m.audio || m.video));
        if (hasAnyMedia(song.media.full)) available.push('full');
        if (song.media.parts) {
            ['soprano', 'alto', 'tenor', 'bass'].forEach((p) => {
                if (hasAnyMedia(song.media.parts[p])) available.push(p);
            });
        }
        return available;
    }

    function cleanMediaPayload(rawMedia) {
        const cleanEntry = (entry) => {
            if (!entry) return null;
            const ytRaw = (entry.youtube || '').trim();
            const mp3Raw = (entry.mp3 || entry.audio || '').trim();
            const videoRaw = (entry.video || '').trim();
            const out = {};
            if (ytRaw) out.youtube = normalizeYouTubeUrl(ytRaw);
            if (mp3Raw) out.mp3 = mp3Raw;
            if (videoRaw) out.video = videoRaw;
            return Object.keys(out).length > 0 ? out : null;
        };

        const media = {};
        const full = cleanEntry(rawMedia && rawMedia.full);
        if (full) media.full = full;

        const parts = {};
        ['soprano', 'alto', 'tenor', 'bass'].forEach((p) => {
            const entry = cleanEntry(rawMedia && rawMedia.parts && rawMedia.parts[p]);
            if (entry) parts[p] = entry;
        });
        if (Object.keys(parts).length > 0) media.parts = parts;

        return media;
    }

    let toastTimer = null;
    function showToast(message, duration) {
        const el = document.getElementById('toast');
        if (!el) return;
        el.textContent = message;
        el.classList.add('show');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            el.classList.remove('show');
        }, duration || 2400);
    }

    global.HosannaUtils = {
        PART_ORDER,
        PART_META,
        escapeHtml,
        sanitizeUrl,
        extractYouTubeVideoId,
        extractYouTubeStartSeconds,
        normalizeYouTubeUrl,
        getKstNow,
        getKstTodayKey,
        toDateKey,
        parseDateKey,
        addDays,
        getUpcomingSundays,
        formatShortMonthDay,
        getWeekRelativeLabel,
        formatServiceDate,
        getNearestSundayKey,
        calcDDay,
        formatTime,
        getMediaForPart,
        getAvailableParts,
        cleanMediaPayload,
        showToast
    };
})(window);
