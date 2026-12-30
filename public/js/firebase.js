/**
 * 호산나 찬양대 연습실 - Firebase 초기화 및 Firestore 데이터 레이어
 */
(function (global) {
    'use strict';

    const DEFAULT_CONFIG = {
        announcements: {
            weekly: '매주 주일 예배 찬양을 미리 연습해주세요.',
            easter: '',
            christmas: '성탄절 칸타타 연습: 주일 오후 2시 연습실'
        },
        showEaster: false,
        showChristmas: true,
        cantatas: {
            easter: {
                title: '부활절 칸타타',
                dDay: '2027-03-28',
                sourceLabel: '',
                sourceUrl: ''
            },
            christmas: {
                title: '별을 따라 걷는 길',
                dDay: '2026-12-25',
                sourceLabel: 'Written by 원사임',
                sourceUrl: 'https://jubil2018.cafe24.com/can/path/online_pt/list.htm'
            }
        }
    };

    const firebaseConfig = {
        projectId: 'hosanna-song'
    };

    let db = null;
    if (typeof firebase !== 'undefined' && firebase.apps) {
        if (!firebase.apps.length) {
            try {
                firebase.initializeApp(firebaseConfig);
            } catch (err) {
                console.warn('Firebase init warning:', err);
            }
        }
        try {
            db = firebase.firestore();
        } catch (err) {
            console.error('Firestore init error:', err);
        }
    }

    function mergeConfig(raw) {
        const data = raw || {};
        const annRaw = data.announcements || {};
        const easterRaw = (data.cantatas && data.cantatas.easter) || {};
        const christmasRaw = (data.cantatas && data.cantatas.christmas) || {};
        const legacyAnn = typeof data.announcement === 'string' ? data.announcement : null;
        return {
            announcements: {
                weekly: typeof annRaw.weekly === 'string'
                    ? annRaw.weekly
                    : DEFAULT_CONFIG.announcements.weekly,
                easter: typeof annRaw.easter === 'string'
                    ? annRaw.easter
                    : DEFAULT_CONFIG.announcements.easter,
                christmas: typeof annRaw.christmas === 'string'
                    ? annRaw.christmas
                    : (legacyAnn !== null ? legacyAnn : DEFAULT_CONFIG.announcements.christmas)
            },
            showEaster: typeof data.showEaster === 'boolean' ? data.showEaster : DEFAULT_CONFIG.showEaster,
            showChristmas: typeof data.showChristmas === 'boolean' ? data.showChristmas : DEFAULT_CONFIG.showChristmas,
            cantatas: {
                easter: {
                    title: easterRaw.title || DEFAULT_CONFIG.cantatas.easter.title,
                    dDay: easterRaw.dDay !== undefined ? easterRaw.dDay : DEFAULT_CONFIG.cantatas.easter.dDay,
                    sourceLabel: easterRaw.sourceLabel || '',
                    sourceUrl: easterRaw.sourceUrl || ''
                },
                christmas: {
                    title: christmasRaw.title || DEFAULT_CONFIG.cantatas.christmas.title,
                    dDay: christmasRaw.dDay !== undefined ? christmasRaw.dDay : DEFAULT_CONFIG.cantatas.christmas.dDay,
                    sourceLabel: christmasRaw.sourceLabel !== undefined ? christmasRaw.sourceLabel : DEFAULT_CONFIG.cantatas.christmas.sourceLabel,
                    sourceUrl: christmasRaw.sourceUrl !== undefined ? christmasRaw.sourceUrl : DEFAULT_CONFIG.cantatas.christmas.sourceUrl
                }
            }
        };
    }

    function cantataSongsRef(type) {
        return db.collection('cantatas').doc(type).collection('songs');
    }

    function weeklySongsRef() {
        return db.collection('weeklySongs');
    }

    function configDocRef() {
        return db.collection('config').doc('app');
    }

    function adminDocRef() {
        return db.collection('config').doc('admin');
    }

    function legacyAnnouncementRef() {
        return db.collection('announcements').doc('latest');
    }

    function serverTimestamp() {
        return firebase.firestore.FieldValue.serverTimestamp();
    }

    async function verifyAdminPassword(entered) {
        const trimmed = (entered || '').trim();
        if (!trimmed) return false;

        try {
            if (db) {
                const doc = await adminDocRef().get();
                if (doc.exists && doc.data() && doc.data().password) {
                    return trimmed === String(doc.data().password).trim();
                }
            }
        } catch (err) {
            console.warn('Admin password check fallback:', err);
        }

        // 초기/폴백 비밀번호 (기존 방식 호환)
        return trimmed === 'hsn1234' || trimmed === 'admin';
    }

    async function saveAdminPassword(newPassword) {
        const trimmed = (newPassword || '').trim();
        if (trimmed.length < 4) {
            throw new Error('비밀번호는 4자 이상으로 입력해주세요.');
        }
        await adminDocRef().set({
            password: trimmed,
            updatedAt: serverTimestamp()
        }, { merge: true });
    }

    async function saveAppConfig(partialConfig) {
        await configDocRef().set({
            ...partialConfig,
            updatedAt: serverTimestamp()
        }, { merge: true });

        // 기존 공지사항 문서와도 호환 유지 (성탄절 공지 동기화)
        if (partialConfig.announcements && typeof partialConfig.announcements.christmas === 'string') {
            legacyAnnouncementRef().set({
                content: partialConfig.announcements.christmas,
                timestamp: serverTimestamp()
            }).catch(() => {});
        }
    }

    async function saveWeeklySong(songId, payload) {
        const data = {
            serviceDate: payload.serviceDate,
            title: payload.title.trim(),
            songbook: (payload.songbook || '').trim(),
            composer: (payload.composer || '').trim(),
            order: Number(payload.order) || 0,
            media: payload.media || {},
            worshipVideoUrl: (payload.worshipVideoUrl || '').trim(),
            updatedAt: serverTimestamp()
        };
        if (songId) {
            await weeklySongsRef().doc(songId).set(data, { merge: false });
            return songId;
        }
        const ref = await weeklySongsRef().add(data);
        return ref.id;
    }

    async function updateWeeklySongWorshipVideo(songId, worshipVideoUrl) {
        await weeklySongsRef().doc(songId).set({
            worshipVideoUrl: (worshipVideoUrl || '').trim(),
            updatedAt: serverTimestamp()
        }, { merge: true });
    }

    async function deleteWeeklySong(songId) {
        await weeklySongsRef().doc(songId).delete();
    }

    async function saveCantataSong(cantataType, songId, payload) {
        const data = {
            title: payload.title.trim(),
            songbook: (payload.songbook || '').trim(),
            composer: (payload.composer || '').trim(),
            order: Number(payload.order) || 0,
            media: payload.media || {},
            updatedAt: serverTimestamp()
        };
        const col = cantataSongsRef(cantataType);
        if (songId) {
            await col.doc(songId).set(data, { merge: false });
            return songId;
        }
        const ref = await col.add(data);
        return ref.id;
    }

    async function deleteCantataSong(cantataType, songId) {
        await cantataSongsRef(cantataType).doc(songId).delete();
    }

    async function swapOrder(collectionRef, songA, songB) {
        const batch = db.batch();
        batch.update(collectionRef.doc(songA.id), { order: songB.order, updatedAt: serverTimestamp() });
        batch.update(collectionRef.doc(songB.id), { order: songA.order, updatedAt: serverTimestamp() });
        await batch.commit();
    }

    async function migrateLegacyChristmasSongs(fallbackSongs) {
        let sourceSongs = [];
        try {
            const snap = await db.collection('songs').orderBy('order').get();
            if (!snap.empty) {
                snap.forEach((doc) => {
                    sourceSongs.push({ id: doc.id, ...doc.data() });
                });
            }
        } catch (err) {
            console.warn('Legacy songs fetch error:', err);
        }

        if (sourceSongs.length === 0 && Array.isArray(fallbackSongs) && fallbackSongs.length > 0) {
            sourceSongs = fallbackSongs;
        }

        if (sourceSongs.length === 0) {
            throw new Error('가져올 기존 성탄절 곡 데이터가 없습니다.');
        }

        const batch = db.batch();
        const col = cantataSongsRef('christmas');
        sourceSongs.forEach((song, idx) => {
            const docId = song.id || `song-${String(idx).padStart(3, '0')}`;
            batch.set(col.doc(docId), {
                title: song.title || `곡 ${idx + 1}`,
                songbook: song.songbook || '',
                composer: song.composer || '',
                order: typeof song.order === 'number' ? song.order : idx,
                media: song.media || {},
                updatedAt: serverTimestamp()
            });
        });
        await batch.commit();
        return sourceSongs.length;
    }

    global.HosannaDB = {
        DEFAULT_CONFIG,
        db,
        mergeConfig,
        cantataSongsRef,
        weeklySongsRef,
        configDocRef,
        legacyAnnouncementRef,
        verifyAdminPassword,
        saveAdminPassword,
        saveAppConfig,
        saveWeeklySong,
        updateWeeklySongWorshipVideo,
        deleteWeeklySong,
        saveCantataSong,
        deleteCantataSong,
        swapOrder,
        migrateLegacyChristmasSongs
    };
})(window);
