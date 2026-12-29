// 슬라이드 도구가 돌려주는 작성 규칙.
export const guide = `슬라이드는 작업 폴더의 slides/<이름>/에 둡니다.
deck.json은 {"v":1,"title":"제목","size":[1280,720],"slides":["cover"]} 모양입니다.
쪽마다 파일 하나이고 이름은 <쪽 id>.html입니다(예: cover.html). 쪽 파일을 먼저 쓴 다음 deck.json의 slides에 쪽 id를 더합니다. id는 영문 소문자, 숫자, 하이픈만 씁니다.
각 쪽은 section[data-slide] 하나입니다. 바로 아래의 모든 요소에는 쪽 안에서 겹치지 않는 data-el과 인라인 left, top, width를 px로 적습니다. height는 글 요소에는 생략해도 됩니다. 따로 움직일 요소는 맨 위에 둡니다. data-el은 고칠 때도 유지합니다.
한 쪽의 예시입니다.
<section data-slide style="background: var(--bg)">
  <h1 data-el="title" style="left:80px; top:64px; width:720px; height:88px">제목</h1>
  <div data-el="card-1" class="card" style="left:80px; top:200px; width:340px; height:260px">
    <h3>소제목</h3>
    <p>본문</p>
  </div>
  <img data-el="shot" src="assets/hub.png" style="left:860px; top:80px; width:340px; height:560px">
</section>
안쪽에는 HTML, SVG와 표를 쓸 수 있습니다.
공통 색은 theme.css의 :root에 --이름으로 정의하고 var(--이름)으로 씁니다. 화면에서 사용자가 고를 수 있는 색이 됩니다. 기본 글꼴은 Pretendard입니다.
그림은 assets/에 넣고 상대 경로로 참조합니다. 그림을 바꿀 때는 새 파일 이름을 씁니다.
기존 화면을 바꿀 때는 실제 캡처를 배경으로 쓰고 바꿀 곳의 좌표를 캡처에서 먼저 잰 뒤 그 자리를 덮습니다.
script, 이벤트 속성, 바깥 주소, CSS url(), @import, @font-face, 역슬래시는 쓰지 않습니다.
고치기 전에 다시 읽고 맡은 자리만 고칩니다. 다 만들면 쪽마다 PNG를 보고 글 넘침과 겹침을 고칩니다.
겹친 요소의 앞뒤는 CSS z-index와 같은 층의 HTML 순서를 따릅니다. 사용자가 배치에서 순서를 바꾸면 그 요소에 data-ez-order가 붙고, 읽기 도구의 "유지할 것"에 field가 order로 나옵니다. 쪽 전체를 다시 쓸 때에도 속성 값과 요소 순서를 유지합니다. 메모에서 앞뒤를 직접 고쳐 달라고 한 요소는 이 속성을 지우고 z-index나 HTML 순서로 배치할 수 있습니다.
공개 링크를 따로 띄우지 말고 사용자에게 대화의 오른쪽 위 사이드 패널 단추를 눌러 "슬라이드"를 여시라고 알립니다. 그 칸에 없으면 입력창 위 EZSlide입니다.`;
