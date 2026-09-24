const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

// FIRESTORE_EMULATOR_HOST 지원
if (process.env.FIRESTORE_EMULATOR_HOST) {
    console.log(`🔧 에뮬레이터 연결 중: ${process.env.FIRESTORE_EMULATOR_HOST}`);
    admin.initializeApp({ projectId: 'hosanna-song' });
} else {
    const serviceAccount = require('./serviceAccountKey.json');
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}

const db = admin.firestore();

async function uploadData() {
    try {
        const rootJsonPath = path.join(__dirname, 'song_data.json');
        const publicJsonPath = path.join(__dirname, 'public', 'song_data.json');

        const songData = JSON.parse(fs.readFileSync(rootJsonPath, 'utf8'));

        // public/song_data.json 자동 복사/동기화
        fs.writeFileSync(publicJsonPath, JSON.stringify(songData, null, 2), 'utf8');
        console.log('✓ public/song_data.json 동기화 완료');

        console.log('곡 데이터 Firestore 업로드 시작...');

        // 각 곡을 Firestore에 업로드
        for (const song of songData) {
            await db.collection('songs').doc(song.id).set(song);
            console.log(`✓ ${song.title} 업로드 완료`);
        }

        // 초기 공지사항 설정
        await db.collection('announcements').doc('latest').set({
            content: '성탄절 칸타타 연습: 주일 오후 2시 연습실',
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log('✓ 공지사항 초기화 완료');

        // 관리자 비밀번호 설정
        await db.collection('config').doc('admin').set({
            password: 'admin'
        });
        console.log('✓ 관리자 설정 완료');

        console.log('\n✅ 모든 데이터 업로드 및 동기화 완료!');
        process.exit(0);
    } catch (error) {
        console.error('❌ 업로드 중 오류 발생:', error);
        process.exit(1);
    }
}

uploadData();
