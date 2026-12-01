# topwar-datahub

여러 TopWar 조사기의 결과를 한 곳에서 병합하고 JSON으로 안전하게 저장한 뒤 GitHub에 순차 배포하는 중앙 서버입니다.

## 프로젝트 정보

- Group ID: `com.hacademy`
- Artifact ID: `datahub`
- Root package: `com.hacademy.datahub`
- Java: 21
- Spring Boot: 4.1.0

## 기본 저장 위치

- 운영 데이터: `%USERPROFILE%\AppData\Local\TopWarDataHub`
- 백업: `D:\topwar-datahub-backup`

운영 데이터와 백업 위치는 `TOPWAR_DATA_ROOT`, `TOPWAR_BACKUP_ROOT` 환경변수로 바꿀 수 있습니다.

## 실행 전 설정

`application-example.yml`을 참고해 조사기별 키를 외부 설정 파일에 작성합니다. 실제 키와 GitHub 토큰은 Git에 커밋하지 않습니다.

```powershell
$env:TOPWAR_DATA_ROOT='C:\Users\PC\AppData\Local\TopWarDataHub'
$env:TOPWAR_BACKUP_ROOT='D:\topwar-datahub-backup'
mvn spring-boot:run -Dspring-boot.run.arguments="--spring.config.additional-location=file:C:/secure/topwar-datahub.yml"
```

## 수집 API

모든 업로드 요청에는 다음 헤더가 필요합니다.

```text
Authorization: Bearer <scanner-key>
X-Scanner-Id: city-01
X-Request-Id: <unique-request-id>
```

엔드포인트:

- `POST /api/v1/city-rewards/server`
- `POST /api/v1/thieves/detected`
- `POST /api/v1/map/server`
- `POST /api/v1/top100/server`
- `GET /status`
- `GET /actuator/health`

도시보상 요청은 `serverId`와 `locations` 배열을 포함해야 하며 해당 서버의 기존 데이터를 교체합니다. 도둑 요청은 같은 필드를 사용하며 기존 목록에 병합됩니다. 도둑은 `objectId/id/oid/uid`가 있으면 해당 식별자로 동일 항목을 판별하고, 식별자가 없으면 서버·좌표·발견시각을 제외한 도둑 정보가 같을 때 동일 항목으로 간주하여 최신 위치로 갱신합니다.

## GitHub 배포

수집된 데이터는 즉시 로컬 JSON에 반영되고 dataset이 dirty 상태가 됩니다. GitHub 배포가 활성화된 경우 단일 스케줄러가 최소 간격을 지키며 한 파일씩 순차 업로드합니다. 409/422는 SHA를 새로 읽고 한 번 재시도하며, 429/403은 업로드를 일시 중지합니다.

GitHub 배포는 대상 저장소 설정이 완성되기 전까지 기본적으로 꺼져 있습니다.

## 백업

매일 오전 3시에 `data`와 `runtime`을 ZIP으로 백업하며 최근 14개를 유지합니다.
