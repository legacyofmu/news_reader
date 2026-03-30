# Daily News Digest (NewsAPI + Hacker News)

로컬 PC에서 매일 오전 09:00(기본 `Asia/Seoul`)에 **NewsAPI + Hacker News**를 수집해서
프로그램 개발/AI/프로그래밍 언어 관심 주제 기반으로 **고정 20개 다이제스트**를 생성합니다.

## 1) 사전 준비
1. Node.js 18 이상 설치
2. NewsAPI 계정 생성 후 API Key 발급

## 2) 설정
1. `.env.example`을 `.env`로 복사
2. `.env`에서 `NEWSAPI_KEY`를 채우기
3. (선택) `ADMIN_TOKEN` 설정
   - 웹에서 “지금 새로고침”을 누를 때 필요할 수 있습니다.

예시:
- `NEWSAPI_KEY=...`
- `ADMIN_TOKEN=change-me`

## 3) 실행
```bash
npm install
npm run dev
```

브라우저에서 `http://localhost:3000` 접속.

## 4) 갱신
- 서버 시작 시 오늘 데이터가 없으면 즉시 생성합니다.
- 매일 09:00에 자동 갱신합니다.
- 웹에서 “지금 새로고침” 버튼으로 수동 갱신도 가능합니다.

## 5) 데이터 위치
- `data/digests/digest-YYYY-MM-DD.json`
- `data/digest-latest.json`

