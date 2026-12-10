# 네이버 로봇 뉴스

기존 AWS 수집기에 NAVER API HUB 뉴스 검색을 추가한다. GitHub Pages나 GitHub Actions에는 인증키를 넣지 않는다. 서버가 수집한 뉴스만 기존 공개 뉴스 응답에 포함한다.

- 검색어: 로봇, 휴머노이드, 액추에이터. 각 60초마다 최신순 100건 조회.
- 정상 호출: 하루 약 4,320회. 재시도를 포함해 이 수집기의 하루 20,000회에서 차단한다.
- 일일 카운터: `ROBOT_ALERTS_DIR/naver-news-usage.json`. 한국시간 자정에 초기화하며 재시작해도 유지한다. 한 서버의 수집기 프로세스 하나에서 사용한다. 같은 API 키를 사용하는 다른 프로그램의 호출은 이 카운터에 포함되지 않는다.
- API 429 응답은 다음 한국시간 자정까지 네이버 호출을 중단한다. 인증 실패는 15분간 대기한다. 5xx 오류만 한 번 재시도하며 이 호출도 카운트한다.
- 네이버 연결 장애나 한도 도달 시 기존 Google News·The Robot Report 수집은 계속한다.
- 첫 수집은 기준 목록만 만들며 기존 기사 알림을 소급 발송하지 않는다. 이후 6시간 이내 새 기사에 기존 텔레그램 알림 정책을 적용한다.
- 중복 기준: 정규화한 제목 또는 원문 URL. 추적용 URL 파라미터는 제외한다. 서로 다른 제목·주소로 발행된 유사 기사는 별개일 수 있다.
- 네이버 `pubDate`는 네이버에 기사가 제공된 시간이다. 이를 원문 최초 발행 시각으로 단정하지 않는다. 수집 데이터에 `dateKind: naver-provided`를 남긴다.

## 서버 설정

NAVER API HUB 애플리케이션에 `NAVER 검색 > 뉴스`를 활성화하고 Client ID와 Client Secret을 발급한다. 이후 서버 터미널에서 실행한다.

```sh
cd /home/ubuntu/cybersecurity-monitor
python3 scripts/setup-naver-news.py
```

입력은 화면에 나타나지 않는다. 값은 `/home/ubuntu/.config/cybersecurity-monitor/credentials/naver-search.json`에 권한 0600으로 저장한다. 수집기는 1분 이내에 설정을 읽는다. 이 파일을 출력하거나 저장소에 복사하지 않는다.

코드를 처음 배포한 경우 기존 systemd 서비스 `cybersecurity-quotes`를 재시작한다. 서비스의 기존 `ROBOT_ALERTS_DIR` 쓰기 권한을 사용하며 포트·방화벽 변경은 없다.

`https://54-116-244-40.sslip.io/live.json?robotNews=1`의 `feeds`에서 네이버 3개 항목의 `ok`, `count`, `lastSuccessAt`을 확인한다. 공개 응답에는 키와 사용량 파일을 포함하지 않는다. 최초 확인 때 기준 목록에 있는 과거 기사가 텔레그램으로 소급 전송되지 않았는지도 확인한다.

## 검증

```sh
node --test test/naver-news.test.mjs test/robot-news.test.mjs test/robot-telegram.test.mjs
python3 -m unittest discover -s test -p test_naver_news_setup.py
```

API 문서: https://api.ncloud-docs.com/docs/naver-api-hub-search-news

인증 문서: https://api.ncloud-docs.com/docs/naver-api-hub-overview
