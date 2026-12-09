# 키움 시세 연결 준비

현재 공개 사이트는 기존 공개 시세를 사용합니다. 이 변경은 키움 인증·시세 조회·실시간 구독을 점검할 클라이언트를 추가합니다. 2026-12-09 사용자 승인 후 AWS Lightsail 서버를 생성하고 고정 IPv4를 연결했습니다. Node.js와 점검 코드는 서버에 설치했으며, 키 등록·실제 접속 테스트·사이트 전환은 아직 완료하지 않았습니다.

## 준비한 코드

- `src/kiwoom-client.mjs`: OAuth 토큰 재사용, 국내·미국 종목 시세 조회, 단일 WebSocket 연결에서 0B·FE 구독. 주문·잔고 API는 구현하지 않습니다.
- `scripts/check-kiwoom.mjs`: 인증, 삼성전자와 애플 시세, 선택적으로 30초간 실시간 구독 확인. 비밀 키·토큰·계좌정보를 출력하지 않습니다.
- `test/kiwoom-client.test.mjs`: 외부 접속 없이 프로토콜·키 비노출·오류 처리 확인.

시세를 사이트에 전달하는 상시 서비스, 재접속·갱신 정책, HTTPS 주소와 프런트 연결은 실제 계정의 수신 결과 확인 후 붙입니다. `receivedAt`은 수신 시각이며 거래 시각으로 대체하지 않습니다.

## 생성한 서버 구성

2026-12-09 공식 요금표 기준: AWS Lightsail, 서울 리전, Linux/Unix, 공인 IPv4 포함, 512MB RAM / 2 vCPU / 20GB SSD / 월 포함 전송량 1TB, 월 USD 5 요금제. 세금·환전 수수료·포함량 초과·추가 리소스는 별도일 수 있습니다. 실제 생성 화면에서 같은 가격과 사양을 확인하고 Ubuntu 24.04 LTS를 선택했습니다.

- 인스턴스: `cybersecurity-quotes`, 서울 `ap-northeast-2a`. 고정 IPv4 리소스: `cybersecurity-quotes-ip`.
- 월 USD 5 요금과 기본 SSH 키 생성을 사용자 승인 후 생성했습니다. 자동 스냅샷·로드밸런서·별도 DB는 사용하지 않습니다.
- SSH 방화벽은 Lightsail 브라우저 SSH만 허용합니다. 관리용 22번 포트를 모든 IP에 개방하지 않습니다.
- 서버 Node.js v24.23.0, 설치한 코드 커밋 `9127f85229ec96acddc06e7f39673b5b5fb3a69f`. Node.js 공식 배포본 SHA-256 확인 및 클라이언트 테스트 7개 통과. API 키가 없는 테스트이므로 실제 키움 접속 성공을 의미하지 않습니다.
- 고정 IPv4를 인스턴스에 연결한 후 키움 허용 IP에 추가합니다. 기존 PC IP는 테스트에 계속 사용할 수 있습니다.
- 키는 서버의 비밀 저장소 또는 서버 내부 접근 제한 파일에 보관합니다. 이 공개 저장소나 사이트에 업로드하지 않습니다.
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

성공 출력은 인증 성공·만료 시각, 두 종목의 현재가, WebSocket 구독 상태와 수신 건수만 포함합니다. 휴장·장외에는 체결 건수가 0일 수 있으며, 구독 성공만으로 시세 수신까지 검증되었다고 판단하지 않습니다. 실제 사이트 전환 전 국내·미국 각 시장의 체결, 가격·거래대금 단위, 시각·세션 처리를 확인합니다.

실패 시 등록한 공인 IP, 실전/모의 키 구분과 키움 서비스 신청 상태를 확인합니다. 오류 응답 원문은 키 노출을 막기 위해 출력하지 않습니다.

## 검증

```sh
node --test test/kiwoom-client.test.mjs
```

API 명세 근거: https://github.com/Kiwoom-Securities/Kiwoom-REST-API (커밋 `9234fda16a6631588e210a608cabf66186dc40ef`), 키움 최신 국내 실시간 가이드 https://openapi.kiwoom.com/guide/apiGuideContents/14/0B . 현재 포털의 공통 WebSocket 경로 `/api/websocket`을 사용합니다.
