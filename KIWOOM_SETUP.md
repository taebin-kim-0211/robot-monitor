# 키움 실시간 시세 운영

2026-12-09 키움 인증, 국내 및 미국 체결 수신, AWS 상시 서비스, HTTPS 인증서, GitHub Pages 연결을 완료했습니다. 공개 사이트에서 전용 서버의 출처와 LIVE 표시를 확인했습니다.

- 사이트: https://taebin-kim-0211.github.io/cybersecurity-monitor/
- 시세: https://54-116-244-40.sslip.io/live.json
- 수집 대상: 보안주와 양자보안의 중복을 제거한 109개 종목. 일본 종목은 네이버 시세를 사용합니다.
- 국내 및 미국: 키움 WebSocket 체결 우선, 화면은 2초마다 확인. 네이버 기준 시세·지수·일본 시세는 10초마다 수집합니다. 수신되지 않은 종목은 네이버 값으로 보완합니다.
- 미국 장전·장후 가격은 정규장 가격과 분리합니다. 미국 시총은 기준 시총에 체결 가격 비율을 적용하며, 거래대금은 단위가 검증된 네이버 값을 유지합니다.
- 네이버 기준 수집이 45초 이상 중단되면 서버는 503을 반환하고 화면은 기존 공개 스냅샷으로 돌아갑니다. 과거 시각을 실시간 수신 시각으로 덮어쓰지 않습니다.

## 준비한 코드

- `src/kiwoom-client.mjs`: OAuth 토큰 재사용, 국내·미국 종목 시세 조회, 단일 WebSocket 연결에서 0B·FE 구독. 주문·잔고 API는 구현하지 않습니다.
- `scripts/check-kiwoom.mjs`: 인증, 삼성전자와 애플 시세, 선택적으로 30초간 실시간 구독 확인. 비밀 키·토큰·계좌정보를 출력하지 않습니다.
- `test/kiwoom-client.test.mjs`: 외부 접속 없이 프로토콜·키 비노출·오류 처리 확인.

`src/kiwoom-live.mjs`와 `scripts/serve-quotes.mjs`가 상시 수집을 담당합니다. 연결 끊김은 5~60초 간격으로 재시도하며, 토큰 만료 전 재인증하고 3분 동안 연결 응답이 없으면 재접속합니다. `receivedAt`은 수신 시각이며 거래 시각으로 대체하지 않습니다.

## 생성한 서버 구성

2026-12-09 공식 요금표 기준: AWS Lightsail, 서울 리전, Linux/Unix, 공인 IPv4 포함, 512MB RAM / 2 vCPU / 20GB SSD / 월 포함 전송량 1TB, 월 USD 5 요금제. 세금·환전 수수료·포함량 초과·추가 리소스는 별도일 수 있습니다. 실제 생성 화면에서 같은 가격과 사양을 확인하고 Ubuntu 24.04 LTS를 선택했습니다.

- 인스턴스: `cybersecurity-quotes`, 서울 `ap-northeast-2a`. 고정 IPv4 리소스: `cybersecurity-quotes-ip`.
- 월 USD 5 요금과 기본 SSH 키 생성을 사용자 승인 후 생성했습니다. 자동 스냅샷·로드밸런서·별도 DB는 사용하지 않습니다.
- SSH 방화벽은 Lightsail 브라우저 SSH만 허용합니다. 관리용 22번 포트를 모든 IP에 개방하지 않습니다.
- 서버 Node.js v24.23.0, Caddy v2.11.9. 1GB 스왑을 기존 디스크 안에 추가했습니다. 별도 유료 리소스는 추가하지 않았습니다.
- 고정 IPv4는 키움 허용 IP에 등록했습니다. HTTP 80은 인증서 발급·갱신과 HTTPS 리디렉션에 사용하며, 사용자 승인 후 HTTPS 443을 IPv4에 열었습니다.
- API 키는 `/home/ubuntu/.config/cybersecurity-monitor/credentials/`에 디렉터리 0700, 파일 0600으로 보관합니다. 저장소에는 키를 넣지 않습니다. 일회용 RSA 암호화로 전송했고 수신 후 전송용 개인키는 삭제했습니다.
- Caddy는 `/live.json`의 GET 요청만 내부 127.0.0.1:8790으로 전달합니다. 다른 경로는 404입니다. 허용 CORS 출처는 사용자의 GitHub Pages입니다.
- 무료 sslip.io DNS와 Let's Encrypt 인증서를 사용합니다. 해당 외부 DNS 가용성에 의존하며, 인증서는 Caddy가 자동 갱신합니다.
- 공개 사이트에 증권사 시세를 표시하는 이용 조건은 별도로 확인합니다. CORS 설정 자체가 데이터 이용 허가나 접근 인증을 대신하지 않습니다.

공식 가격: https://aws.amazon.com/lightsail/pricing/
키움 등록 안내: https://openapi.kiwoom.com/intro/serviceInfo

## PC/서버에서 접속 점검

Node.js 22 이상이 필요합니다. 등록한 공인 IP에서 실행합니다. 이미 내려받은 키 파일을 사용하며 내용을 채팅이나 명령줄 인자로 붙여넣지 않습니다.

Windows PowerShell에서 아래 경로를 본인 파일 위치로 바꿉니다.

```powershell
$env:KIWOOM_APP_KEY_FILE = 'C:\private\appkey.txt'
$env:KIWOOM_APP_SECRET_FILE = 'C:\private\appsecret.txt'
$env:KIWOOM_MODE = 'real'
node scripts/check-kiwoom.mjs --stream
```

Linux에서는 저장소 밖의 권한 제한 설정 파일에 경로를 입력하고 실행할 수 있습니다.

```sh
node --env-file=/private/kiwoom.env scripts/check-kiwoom.mjs --stream
```

성공 출력은 인증 성공·만료 시각, 두 종목의 현재가, WebSocket 구독 상태와 수신 건수만 포함합니다. 휴장·장외에는 체결 건수가 0일 수 있습니다. 운영 중에는 동시 WebSocket을 만들지 않도록 수동 스트림 점검 전에 서비스를 중지합니다.

## 서비스 관리

```sh
sudo systemctl status cybersecurity-quotes caddy
sudo journalctl -u cybersecurity-quotes -n 20 --no-pager
sudo systemctl restart cybersecurity-quotes
```

서비스는 재부팅 후 자동 시작합니다. `deploy/`에 systemd 및 Caddy 구성이 있습니다. GitHub Pages 작업은 원본 사이트를 동기화한 뒤 `scripts/apply-site-overrides.mjs`를 실행하여 전용 시세 주소를 유지합니다. 뉴스·재무·과거 자료 및 장애 시 공개 스냅샷은 원본 공개 자료를 계속 사용합니다.

실패 시 등록한 공인 IP, 실전/모의 키 구분과 키움 서비스 신청 상태를 확인합니다. 오류 응답 원문은 키 노출을 막기 위해 출력하지 않습니다.

## 검증

```sh
node --test test/kiwoom-client.test.mjs test/kiwoom-live.test.mjs test/public-live.test.mjs test/quote-feed.test.mjs test/quote-status.test.mjs
node scripts/verify-site.mjs dist --public
```

서버에서 HTTP 경계 검사를 포함한 최초 23개 테스트 통과, 이후 영문이 포함된 KRX 코드 `0015S0` 전체 구독 회귀 검사를 추가했습니다. 실제 인증, 0B·FE 체결 수신, HTTPS 200, 109개 시세, CORS, 비공개 경로 404, 재시작 후 재연결, 배포 화면 LIVE를 확인했습니다. 미국 정규장 전환은 시간 변환 단위 검사로 검증했으며 실제 정규장 관찰은 별도입니다.

API 명세 근거: https://github.com/Kiwoom-Securities/Kiwoom-REST-API (커밋 `9234fda16a6631588e210a608cabf66186dc40ef`), 키움 최신 국내 실시간 가이드 https://openapi.kiwoom.com/guide/apiGuideContents/14/0B . 현재 포털의 공통 WebSocket 경로 `/api/websocket`을 사용합니다.
