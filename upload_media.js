const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

// Firebase Admin 초기화
const serviceAccount = require('./serviceAccountKey.json');

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    storageBucket: 'hosanna-song.appspot.com'
});

const bucket = admin.storage().bucket();

// 로컬 public/media 폴더 경로
const PUBLIC_MEDIA_DIR = path.join(__dirname, 'public', 'media');

async function uploadMediaFiles() {
    try {
        console.log('public/media 폴더의 파일 업로드 시작...\n');

        if (!fs.existsSync(PUBLIC_MEDIA_DIR)) {
            console.error('❌ public/media 폴더를 찾을 수 없습니다.');
            process.exit(1);
        }

        const files = fs.readdirSync(PUBLIC_MEDIA_DIR);
        let uploaded = 0;
        let total = files.length;

        for (const fileName of files) {
            const localPath = path.join(PUBLIC_MEDIA_DIR, fileName);
            const stats = fs.statSync(localPath);
            if (stats.isDirectory()) continue;

            const remotePath = `media/${fileName}`;
            const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(2);

            console.log(`업로드 중: ${fileName} (${fileSizeMB}MB)...`);

            await bucket.upload(localPath, {
                destination: remotePath,
                metadata: {
                    contentType: getContentType(fileName),
                    cacheControl: 'public, max-age=31536000',
                }
            });

            const file = bucket.file(remotePath);
            await file.makePublic();

            uploaded++;
            console.log(`✓ ${fileName} 업로드 완료 (${uploaded}/${total})\n`);
        }

        console.log(`\n✅ 총 ${uploaded}개 파일 업로드 완료!`);
        process.exit(0);
    } catch (error) {
        console.error('❌ 업로드 중 오류 발생:', error);
        process.exit(1);
    }
}

function getContentType(fileName) {
    const ext = path.extname(fileName).toLowerCase();
    const types = {
        '.mp4': 'video/mp4',
        '.mp3': 'audio/mpeg',
        '.m4a': 'audio/mp4',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png'
    };
    return types[ext] || 'application/octet-stream';
}

uploadMediaFiles();
