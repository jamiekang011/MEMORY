# 메모리 섹터 리포트 — 자동 갱신 사이트

정적 사이트 하나에 세 겹의 데이터 갱신이 붙어 있다.

| 층 | 주기 | 동작 방식 | 배포 필요 |
|---|---|---|---|
| TradingView 차트 | 실시간 | 임베드 위젯 | 없음 |
| 시세 타일 · 뉴스 피드 | 열 때마다 / 5~15분 | 브라우저에서 직접 fetch | 없음 |
| 일일 스냅샷 (`data/market.json`) | 하루 1회 | GitHub Actions가 커밋 | 리포지토리 |

앞의 두 층은 파일만 열어도 동작한다. 스냅샷만 리포지토리 설정이 필요하다.

**비용은 전부 0원이다.** TradingView 위젯, Stooq, 구글 뉴스 RSS는 무료이고,
GitHub Actions는 공개 리포에서 무제한 무료이며 이 작업은 하루 30초 남짓 쓴다.

---

## 1. 파일 구조

```
index.html                     사이트 본체 (단일 파일)
data/market.json               일일 스냅샷 — Actions가 생성·갱신
scripts/update-data.js         스냅샷 수집 스크립트 (의존성 없음)
.github/workflows/daily.yml    매일 06:30 KST 실행
package.json                   ESM 설정만
```

## 2. 배포

### GitHub Pages + Actions

```bash
git init && git add . && git commit -m "init"
git remote add origin git@github.com:USER/REPO.git
git push -u origin main
```

- Settings → Pages → Source를 `main` 브랜치 루트로 지정
- Settings → Actions → General → Workflow permissions를 **Read and write**로 변경
  (이걸 안 하면 워크플로가 커밋을 push하지 못한다)
- Actions 탭에서 **일일 데이터 갱신** → Run workflow로 첫 실행. `data/market.json`이 생성된다

### 그 외

Netlify Drop, Vercel, Cloudflare Pages 어디든 폴더째 올리면 된다.
다만 스냅샷 자동 갱신은 GitHub Actions에 의존하므로, 다른 곳에 배포하더라도
리포지토리는 GitHub에 두고 그쪽을 연결하는 편이 낫다.

## 3. 로컬 확인

```bash
node scripts/update-data.js     # 스냅샷 갱신
python3 -m http.server 8080     # file:// 은 fetch가 막히므로 서버로 열 것
```

## 4. 손볼 만한 곳

- **종목 추가** — `scripts/update-data.js`의 `TICKERS`와 `index.html`의 동명 배열, 두 곳 모두 수정. Stooq 심볼 규칙은 미국 `mu.us`, 지수 `^sox`, 한국 `005930.kr`
- **뉴스 키워드** — 양쪽 파일의 `QUERIES`
- **본문 고정 수치 기준일** — 스냅샷이 있으면 `updated` 값을 자동으로 쓴다. 스냅샷이 없을 때만 `index.html`의 `2026-07-29` 폴백이 사용된다
- **CORS 프록시** — 지금은 `api.allorigins.win`을 폴백으로 쓴다. 공개 무료 서비스라 간헐적으로 느리다. 안정성이 필요하면 Cloudflare Worker를 하나 띄우고 `getText()`의 프록시 주소만 바꾸면 된다 (무료 티어로 충분하다)

## 5. 알아둘 점

- 스냅샷이 3일 이상 지나면 상태등이 노랗게 바뀌고 경과일이 표시된다. Actions가 멈춘 걸 눈으로 알아채기 위한 장치다
- 스크립트는 종목별 수집 실패 시 이전 값을 유지한다. 일시적 장애로 데이터가 비지 않는다
- 본문의 서술과 표(실적, 전망 수치)는 자동 갱신되지 않는다. 사람이 판단해 고쳐야 하는 부분이다
- 외부 유료 API를 쓰지 않는다. 키를 관리할 일도, 요금이 새어 나갈 일도 없다
- 이 사이트는 정보 정리이며 투자 권유가 아니다
