# hosanna-song

호산나 찬양대 연습을 위한 웹 앱

## 🎵 소개

호산나 찬양대 연습를 위한 파트별(소프라노, 알토, 테너, 베이스) 동영상 및 음원 재생 웹 앱입니다.

## 🚀 시작하기

### 1. 의존성 설치

```bash
npm install
```

### 2. Firebase Service Account Key 설정

1. [Firebase Console](https://console.firebase.google.com/) > 프로젝트 설정 > 서비스 계정
2. "새 비공개 키 생성" 클릭
3. 다운로드한 JSON 파일을 `serviceAccountKey.json`으로 프로젝트 루트에 저장

### 3. 데이터 업로드

```bash
# Firestore에 곡 데이터 업로드
npm run upload-data

# Firebase Storage에 미디어 파일 업로드 (시간이 오래 걸릴 수 있음)
npm run upload-media
```

### 4. 로컬 테스트

```bash
# Firebase 에뮬레이터 실행
firebase emulators:start
```

브라우저에서 `http://localhost:5000` 접속

### 5. 배포

```bash
# Firestore 보안 규칙과 호스팅 함께 배포
npx firebase deploy --only firestore:rules,hosting
```

## 📁 프로젝트 구조

```
hosanna_song/
├── public/               # 호스팅 파일
│   ├── index.html        # 메인 앱
│   ├── css/              # 스타일시트
│   ├── js/               # 앱 로직 (firebase.js, admin.js 등)
│   └── res/              # 리소스 (cover.jpg 등)
├── firestore.rules       # Firestore 보안 규칙 (관리자 쓰기 권한 제어)
├── song_data.json        # 곡 데이터
├── upload_data.js        # Firestore 업로드 스크립트
├── upload_media.js       # Storage 업로드 스크립트
├── firebase.json         # Firebase 설정
└── package.json          # npm 설정
```

## 🔑 관리자 기능 및 보안 설정 (Firebase Authentication)

관리자 로그인은 **Firebase Authentication(이메일/비밀번호)** + **Firestore 보안 규칙(`firestore.rules`)**으로 보호됩니다.

- **진입 방법**: 우측 상단 톱니바퀴(설정) 아이콘 또는 D-Day 배지 클릭 → 관리자 이메일/비밀번호 입력
- **세션 유지**: `SESSION` persistence 적용 (새로고침 시 유지, 탭/브라우저 종료 시 자동 로그아웃)
- **비밀번호 관리**: 로그인 모달의 **비밀번호 재설정**(이메일 발송) 및 관리자 화면의 **비밀번호 변경**(현재 비밀번호 재인증 + 6자 이상) 지원

### 초기 설정 절차

1. [Firebase Console](https://console.firebase.google.com/) → **빌드(Build) 또는 보안(Security) → Authentication → Sign-in method**에서 **이메일/비밀번호** 로그인을 활성화합니다.
   - *(최신 Firebase 콘솔 UI에서는 **보안(Security)** 카테고리 안에 `Authentication`이 위치할 수 있습니다.)*
2. **Authentication → Users**에서 **사용자 추가**로 관리자 이메일 계정을 생성하고, 생성된 계정의 **사용자 UID**를 복사합니다.
3. **빌드 → Firestore Database → 데이터**에서 `admins` 컬렉션을 만들고, **문서 ID**를 복사한 **UID**로 설정하여 문서를 추가합니다. (예: `{ "role": "admin" }`)
4. **프로젝트 설정 → 일반 → 내 앱(웹 앱)**의 `apiKey`와 `authDomain` 값을 [public/js/firebase.js](public/js/firebase.js)의 `firebaseConfig`에 입력합니다.
5. 보안 규칙과 호스팅을 배포합니다:
   ```bash
   npx firebase deploy --only firestore:rules,hosting
   ```

### 관리자 추가 / 해제

- **추가**: `Authentication → Users`에서 계정 생성 후, 복사한 UID를 문서 ID로 하여 Firestore `admins/{uid}` 문서를 생성합니다.
- **해제**: Firestore `admins/{uid}` 문서를 삭제하면 즉시 관리자 권한이 제거됩니다. (필요 시 `Authentication → Users`에서도 계정 비활성화/삭제)

### Firestore 보안 규칙 요약 (`firestore.rules`)

| 경로 | 읽기 | 쓰기 |
| --- | --- | --- |
| `config/app`, `announcements/latest` | 전체 공개 | 관리자만 |
| `weeklySongs/{songId}` | 전체 공개 | 관리자만 |
| `cantatas/{type}/songs/{songId}`, `songs/{songId}` | 전체 공개 | 관리자만 |
| `admins/{uid}` | 본인 UID만 | 차단 (콘솔/Admin SDK만 가능) |
| 그 외 모든 경로 | 차단 | 차단 |

- **관리자 판별 기준**: Custom Claim(`admin == true`) 또는 `admins/{uid}` 문서 존재 여부
- 기존에 사용하던 평문 비밀번호 문서(`config/admin`)는 삭제되었으며, 기본 규칙에 의해 접근이 전면 차단됩니다.

## 📝 라이선스

MIT
