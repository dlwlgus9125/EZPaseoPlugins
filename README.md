# EZ Paseo 플러그인

[Paseo](https://paseo.sh)에 더하는 플러그인 여섯입니다. 화면의 말은 모두 한국어입니다.

| 폴더 | 이름 | 하는 일 |
|---|---|---|
| `orchestration` | 오케스트레이션 | **비서**가 일상 조사와 작은 일을 끝내고, 말한 것을 기억하고, 큰 일은 맡을 대화로 넘긴 뒤 끝날 때까지 챙긴다. 팀장은 계획서를 승인받고 작업자에게 나눠 맡긴 뒤 확인해서 보고한다 |
| `graph` | 그래프 | 누가 누구에게 무엇을 맡겼고 지금 어느 단계인지 그린다. 대화의 오른쪽 위 단추에서 연다(허브 없이 쓰면 입력창 위 "그래프") |
| `hub` | 허브 | 도는 대화와 내 답을 기다리는 대화를 한 화면에서 읽고 답한다 |
| `traits` | 특성 | 대화에 일하는 성격을 붙인다. 새 대화는 사전 검토, 간결성, 변경 범위 준수, 완료 기준 검증을 켠 채 시작하고, 대화마다 끄거나 바꾼다 |
| `day` | 내 하루 | 할 일, 일정, 알림, 메모, 예약 작업, 아침 브리핑 |
| `slide` | EZSlide | AI가 만든 슬라이드를 대화 옆 탭에서 직접 고치고 메모를 보낸다 |

## 한 번에 설치

Paseo를 켜 둔 컴퓨터의 터미널에서 실행합니다. 1~2분 걸립니다.

```bash
npx --yes github:dlwlgus9125/EZPaseoPlugins
```

- 필요한 것: Paseo 0.22.3 이상, [Node.js](https://nodejs.org)(npm 포함), [Git](https://git-scm.com).
- 플러그인이 꺼져 있으면 `disabled`로 나옵니다. Paseo의 **설정 → 플러그인**에서 켭니다.
- **업데이트**도 같은 명령입니다. 여기서 받은 것은 새로 고치고, 다른 곳에서 설치한 같은 이름의 플러그인은 건드리지 않습니다.
- 다른 Paseo에 설치하려면 뒤에 `--host <주소>`나 `--home <폴더>`를 붙입니다.

> 플러그인은 격리되지 않은 코드입니다. 설치한 컴퓨터의 파일, 명령, 네트워크를 쓸 수 있으니 코드를 보고 믿을 수 있을 때만 설치하세요.

## 하나씩 설치

여섯은 따로 설치해도 됩니다. 폴더 이름만 바꿉니다.

```bash
paseo plugin install github:dlwlgus9125/EZPaseoPlugins:graph
paseo plugin update ez-graph
paseo plugin remove ez-graph
```

Paseo에 적는 이름은 폴더 이름 앞에 `ez-`를 붙인 것입니다. 저장소 주소만으로는 설치되지 않습니다. 플러그인이 여섯이라 `:폴더`가 필요합니다.

`paseo` 명령이 터미널에 없으면 데스크톱 앱에 든 것을 씁니다. Windows는 `%LOCALAPPDATA%\Programs\Paseo\resources\bin\paseo.cmd`, macOS는 `/Applications/Paseo.app/Contents/Resources/bin/paseo`입니다.

## 설치한 뒤

- **허브**는 왼쪽 사이드바에 한 줄로 생깁니다. 허브와 대화의 **오른쪽 위 단추**를 누르면 결재함, 프로젝트, 내 하루, 챙기는 일·기억, 그래프, 슬라이드가 나옵니다. 허브 없이 설치하면 비서와 내 하루가 사이드바에 따로 한 줄씩 생깁니다.
- **팀장**을 쓰려면 에이전트 프로필을 하나 만들고 시스템 프롬프트 첫 줄에 `[ez.role: lead]`를 적습니다. 새 대화에서 그 프로필을 고르면 팀장이 됩니다. 비서와 업무 지휘는 프로필이 없으면 이것으로 열립니다. 따로 두려면 `[ez.role: secretary]`, `[ez.role: command]`를 씁니다.
- 역할이 하는 행동은 **설정 → 플러그인 → 오케스트레이션**에서 한 줄씩 고칩니다.
- **내 하루의 일정**은 Claude에 연결된 구글 캘린더를 읽습니다. 처음에는 꺼져 있습니다.
- **EZSlide**의 그림 저장에는 Edge나 Chrome이 필요합니다. 슬라이드는 말로 부탁하면 만들어집니다.

## 저장되는 곳

모두 설치한 컴퓨터의 `<Paseo 홈>/plugin-data/`(보통 `~/.paseo/plugin-data/`)에 있습니다. 암호로 잠겨 있지 않습니다. 슬라이드만 작업 폴더의 `slides/`에 생깁니다. 이 플러그인들이 따로 자료를 보내는 서버는 없습니다. 대화 내용은 쓰시는 AI(Claude, Codex 등)로 갑니다.

## 확인한 환경

Windows 11, Paseo 0.22.3입니다. macOS와 Linux에서는 설치해 보지 않았습니다.

## 라이선스

소스 공개, 비상업용입니다. [PolyForm Noncommercial 1.0.0](LICENSE.md)을 따릅니다.

- 비상업적으로는 쓰고, 고치고, 다시 공유해도 됩니다. 공유할 때는 `LICENSE.md`를 함께 전달합니다.
- **상업적 이용은 따로 허가를 받아야 합니다.** [이슈](https://github.com/dlwlgus9125/EZPaseoPlugins/issues)로 문의해 주세요.
- 정확한 조건은 위의 요약이 아니라 `LICENSE.md`의 원문을 따릅니다.
- 함께 든 다른 사람의 글과 글꼴은 저마다의 라이선스를 따릅니다. [THIRD-PARTY.md](THIRD-PARTY.md)를 봅니다.
