/**
 * 호산나 찬양대 연습실 - Firebase 초기화 및 Firestore / Auth 데이터 레이어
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

    // Firebase 콘솔 > 프로젝트 설정 > 일반 > 내 앱(웹 앱)의 설정값을 입력하세요.
    // Firebase Authentication을 사용하려면 apiKey와 authDomain이 필요합니다.
    const firebaseConfig = {
        apiKey: 'AIzaSyBkeaDGukyUHc3KMIVjMlP7vc7udmjxiIQ',
        authDomain: 'hosanna-song.firebaseapp.com',
        projectId: 'hosanna-song'
    };

    let db = null;
    let auth = null;
    let authConfigured = Boolean(firebaseConfig.apiKey);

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
        if (authConfigured && typeof firebase.auth === 'function') {
            try {
                auth = firebase.auth();
                auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).catch((err) => {
                    console.warn('Auth persistence warning:', err);
                });
            } catch (err) {
                console.error('Firebase Auth init error:', err);
                auth = null;
                authConfigured = false;
            }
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

    function adminsDocRef(uid) {
        return db.collection('admins').doc(uid);
    }

    function legacyAnnouncementRef() {
        return db.collection('announcements').doc('latest');
    }

    function serverTimestamp() {
        return firebase.firestore.FieldValue.serverTimestamp();
    }

    function mapAuthError(err) {
        const code = (err && err.code) || '';
        switch (code) {
            case 'auth/invalid-email':
                return '올바른 이메일 주소를 입력해주세요.';
            case 'auth/user-not-found':
            case 'auth/wrong-password':
            case 'auth/invalid-credential':
            case 'auth/invalid-login-credentials':
                return '이메일 또는 비밀번호가 올바르지 않습니다.';
            case 'auth/too-many-requests':
                return '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요.';
            case 'auth/user-disabled':
                return '비활성화된 계정입니다. 관리자에게 문의하세요.';
            case 'auth/network-request-failed':
                return '네트워크 연결을 확인해주세요.';
            case 'auth/weak-password':
                return '비밀번호는 6자 이상으로 입력해주세요.';
            case 'auth/requires-recent-login':
                return '보안을 위해 다시 로그인한 뒤 시도해주세요.';
            case 'auth/operation-not-allowed':
                return 'Firebase 콘솔에서 이메일/비밀번호 로그인을 활성화해주세요.';
            case 'auth/api-key-not-valid':
            case 'auth/invalid-api-key':
                return 'Firebase 웹 앱 apiKey 설정이 올바르지 않습니다.';
            case 'permission-denied':
                return '관리자 권한이 없거나 Firestore 보안 규칙이 설정되지 않았습니다.';
            default:
                return (err && err.message) || '인증 처리 중 오류가 발생했습니다.';
        }
    }

    function isAuthConfigured() {
        return authConfigured && !!auth;
    }

    function getCurrentUser() {
        return auth ? auth.currentUser : null;
    }

    function onAuthStateChanged(callback) {
        if (!auth) {
            callback(null);
            return () => {};
        }
        return auth.onAuthStateChanged(callback);
    }

    async function checkAdminPermission(user) {
        if (!user || !db) return false;
        try {
            // Custom claim이 있으면 바로 허용
            const tokenResult = await user.getIdTokenResult();
            if (tokenResult && tokenResult.claims && tokenResult.claims.admin === true) {
                return true;
            }
        } catch (err) {
            console.warn('Token claim check warning:', err);
        }

        // Firestore admins/{uid} 문서 존재 여부 확인
        const doc = await adminsDocRef(user.uid).get();
        return doc.exists;
    }

    async function signInAdmin(email, password) {
        if (!isAuthConfigured()) {
            throw new Error('public/js/firebase.js에 Firebase apiKey를 먼저 설정해주세요.');
        }
        const trimmedEmail = (email || '').trim();
        if (!trimmedEmail || !password) {
            throw new Error('이메일과 비밀번호를 모두 입력해주세요.');
        }
        const cred = await auth.signInWithEmailAndPassword(trimmedEmail, password);
        const allowed = await checkAdminPermission(cred.user);
        if (!allowed) {
            await auth.signOut();
            throw new Error('관리자 권한이 없는 계정입니다. (admins 컬렉션 등록 필요)');
        }
        return cred.user;
    }

    async function signOutAdmin() {
        if (!auth) return;
        await auth.signOut();
    }

    async function sendAdminPasswordReset(email) {
        if (!isAuthConfigured()) {
            throw new Error('public/js/firebase.js에 Firebase apiKey를 먼저 설정해주세요.');
        }
        const trimmedEmail = (email || '').trim();
        if (!trimmedEmail) {
            throw new Error('비밀번호 재설정 메일을 받을 이메일을 입력해주세요.');
        }
        await auth.sendPasswordResetEmail(trimmedEmail);
    }

    async function changeAdminPassword(currentPassword, newPassword) {
        if (!isAuthConfigured()) {
            throw new Error('Firebase Authentication이 설정되지 않았습니다.');
        }
        const user = auth.currentUser;
        if (!user || !user.email) {
            throw new Error('로그인된 관리자 계정을 찾을 수 없습니다.');
        }
        if (!currentPassword) {
            throw new Error('현재 비밀번호를 입력해주세요.');
        }
        if (!newPassword || newPassword.length < 6) {
            throw new Error('새 비밀번호는 6자 이상으로 입력해주세요.');
        }
        const credential = firebase.auth.EmailAuthProvider.credential(user.email, currentPassword);
        await user.reauthenticateWithCredential(credential);
        await user.updatePassword(newPassword);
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
        auth,
        mergeConfig,
        cantataSongsRef,
        weeklySongsRef,
        configDocRef,
        adminsDocRef,
        legacyAnnouncementRef,
        isAuthConfigured,
        getCurrentUser,
        onAuthStateChanged,
        checkAdminPermission,
        mapAuthError,
        signInAdmin,
        signOutAdmin,
        sendAdminPasswordReset,
        changeAdminPassword,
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
