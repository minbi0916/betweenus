let blobs = [];
let selectedBlob = null;
let newBlob = null;
let selecting = false;
let scene2 = false;
let scene2StartTime = 0;
let exploded = false;
let cracked = false;
let particles = [];
let resetButton;

// 타이머 및 성공 판정 변수
let connectionStartTime = 0;
let timeOutSuccess = false;
const TIME_LIMIT = 30000; // 30초 (밀리초 단위)

// 경고 상태
let warningClose = false;
let warningFar = false;

// ----------------------------------------------------
// Web Serial API 전역 변수 및 센서 관련 설정
// ----------------------------------------------------
let port;
let reader;
let sensorDistance = 30; // 초기 센서값 기본 설정 (cm 단위)

function setup() {
  createCanvas(windowWidth, windowHeight);
  createScene1();

  // 리셋 버튼 스타일 설정
  resetButton = createButton("RESET");
  resetButton.position(30, 30);
  resetButton.style("padding", "12px 20px");
  resetButton.style("font-size", "16px");
  resetButton.mousePressed(resetScene);
  resetButton.hide();
}

function draw() {
  background(255);
  translate(width / 2, height / 2);

  warningClose = false;
  warningFar = false;

  // 백그라운드에서 실시간으로 시리얼 데이터 추적
  readSerial();

  // ----------------------------------------------------
  // 장면2 (인터랙션 핵심 구간 및 30초 카운트다운)
  // ----------------------------------------------------
  if (scene2 && !exploded && !cracked && !timeOutSuccess) {

    // 30초 타임아웃 체크 (보드 연결 성공 시점 기준)
    if (connectionStartTime > 0) {
      let elapsedTime = millis() - connectionStartTime;
      
      // 화면 상단에 남은 시간 시각화 표기 (원하면 지워도 됩니다)
      let timeLeft = max(0, Math.ceil((TIME_LIMIT - elapsedTime) / 1000));
      push();
      resetMatrix(); // 텍스트 고정을 위해 평행이동 초기화
      fill(138, 108, 84);
      textSize(20);
      textAlign(RIGHT, TOP);
      text("TIME LEFT: " + timeLeft + "s", width - 30, 30);
      pop();

      // 30초 동안 터지거나 찢어지지 않고 버텼을 때 성공 판정!
      if (elapsedTime >= TIME_LIMIT) {
        timeOutSuccess = true;
        resetButton.show();
      }
    }

    // 초음파 센서 실시간 거리값 매핑 안정화
    let offset = map(sensorDistance, 5, 50, -400, 400, true);
    offset *= 0.55;

    // 중앙 넘지 않기
    selectedBlob.targetX = min(-300 - offset, -80);
    newBlob.targetX = max(300 + offset, 80);

    // 판정은 3초 뒤부터
    if (millis() - scene2StartTime > 3000) {
      let distance = abs(newBlob.x - selectedBlob.x);
      let spike = selectedBlob.spikeLength;

      let minDistance = 35 + spike * 1.2; 
      let maxDistance = 1450 - spike * 1.4; 

      if (distance < minDistance + 140) warningClose = true;
      if (distance > maxDistance - 140) warningFar = true;

      // 폭발 판정
      if (distance < minDistance) {
        exploded = true;
        createExplosion();
        resetButton.show();
      }

      // 갈라짐 판정
      if (distance > maxDistance) {
        cracked = true;
        createCrack();
        resetButton.show();
      }
    }
  }

  // Blob 업데이트 및 출력
  let mx = mouseX - width / 2;
  let my = mouseY - height / 2;
  
  blobs.forEach(blob => {
    blob.checkHover(mx, my); // 마우스 호버 체크
    blob.update();
    blob.display();
  });

  // 새 Blob 업데이트 및 출력
  if (newBlob) {
    newBlob.update();
    newBlob.display();
  }

  // 파편 이펙트 업데이트 및 출력
  particles.forEach(p => {
    p.update();
    p.display();
  });

  // 30초 버티기 성공 시 타이포그래피 출력
  if (timeOutSuccess) {
    push();
    resetMatrix();
    textAlign(CENTER, CENTER);
    fill(0, 170, 80); // 산뜻한 초록색 성공 메시지
    textSize(64);
    textStyle(BOLD);
    text("SUCCESS", width / 2, height / 2);
    pop();
  }
}

// ----------------------------------------------------
// 순서 변경이 적용된 mousePressed
// ----------------------------------------------------
function mousePressed() {
  if (selecting) return;

  let mx = mouseX - width / 2;
  let my = mouseY - height / 2;

  for (let blob of blobs) {
    let d = dist(mx, my, blob.x, blob.y);

    if (d < blob.r / 2) {
      selecting = true;
      selectedBlob = blob;

      // [루프 구조 핵심] 이미 보드가 연결된 상태라면 (두 번째 루프부터)
      if (port && port.readable) {
        showGifGuide(); // 연결창 건너뛰고 바로 5초 가이드로!
      } else {
        // 최초 1회만 보드 연결창 띄우기
        initSerial(); 
      }
      break;
    }
  }
}

// ----------------------------------------------------
// Web Serial 통신 초기화 및 타이머 시작
// ----------------------------------------------------
async function initSerial() {
  try {
    port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 }); 
    
    let decoder = new TextDecoderStream();
    port.readable.pipeTo(decoder.writable);
    
    let lineReader = decoder.readable.pipeThrough(new TransformStream(new LineBreakTransformer())).getReader();
    reader = lineReader;
    
    document.getElementById('serial-guide').style.color = '#00aa50';
    document.getElementById('serial-guide').innerText = '✅ ESP32 연결 성공!';

    // 보드 연결창이 닫히면 바로 5초 가이드 켜기
    showGifGuide();

  } catch (error) {
    console.error("시리얼 포트 오픈 실패:", error);
    document.getElementById('serial-guide').innerText = '❌ 연결에 실패했습니다. 다시 시도해 주세요.';
    selecting = false;
    selectedBlob = null;
  }
}

// 장면 2를 안전하게 시작하는 헬퍼 함수 분리
// [수정] 원 클릭 또는 보드 연결 직후 GIF 가이드를 5초간 보여주는 함수
function showGifGuide() {
  scene2 = false; // 아직 게임 시작 안 함
  
  // HTML의 GIF 레이어 보이기 (flex로 중앙 정렬 유지)
  const gifContainer = document.getElementById('gif-container');
  const gifTimer = document.getElementById('gif-timer');
  if (gifContainer) gifContainer.style.display = 'flex';

  let countdown = 5;
  if (gifTimer) gifTimer.innerText = `책을 열고 닫으며 거리를 조절해보세요... ${countdown}초`;

  // 1초마다 카운트다운 텍스트 변경하는 타이머
  let countdownInterval = setInterval(() => {
    countdown--;
    if (gifTimer) gifTimer.innerText = `책을 열고 닫으며 거리를 조절해보세요... ${countdown}초`;
    if (countdown <= 0) {
      clearInterval(countdownInterval);
    }
  }, 1000);

  // 정확히 5초(5000ms) 뒤에 GIF 레이어를 닫고 진짜 게임(Scene2)을 시작합니다.
  setTimeout(() => {
    if (gifContainer) gifContainer.style.display = 'none';
    
    // 5초가 지난 '바로 그 순간'부터 게임 타이머와 센서 측정을 시작합니다!
    connectionStartTime = millis();
    scene2 = true;
    scene2StartTime = millis();

    // 화면 변환 완료
    blobs = [selectedBlob];
    selectedBlob.moveTo(-300, 0);
    newBlob = new AppearingBlob(300, 0, selectedBlob.r);
  }, 5000);
}

class LineBreakTransformer {
  constructor() { this.container = ''; }
  transform(chunk, controller) {
    this.container += chunk;
    const lines = this.container.split('\r\n');
    this.container = lines.pop();
    lines.forEach(line => controller.enqueue(line));
  }
  flush(controller) { if (this.container) { controller.enqueue(this.container); } }
}

async function readSerial() {
  if (reader) {
    try {
      const { value, done } = await reader.read();
      if (done) { reader.releaseLock(); return; }
      
      if (value) {
        let cleanedValue = value.replace(/[^0-9.]/g, ''); 
        let parsedVal = parseFloat(cleanedValue);
        
        if (!isNaN(parsedVal) && parsedVal >= 2 && parsedVal <= 400) {
          if (abs(parsedVal - sensorDistance) > 80 && sensorDistance !== 30) {
            return;
          }
          sensorDistance = parsedVal; 
          
          let debugElt = document.getElementById('debug-val');
          if (debugElt) {
            debugElt.innerText = Math.round(sensorDistance);
          }
        }
      }
    } catch (error) {
      console.error("시리얼 데이터 수신 에러:", error);
    }
  }
}

// ===================================
// 오리지널 데이터 클래스 및 보조 함수 라인 (호버 감션 추가)
// ===================================

class Blob {
  constructor(x, y, r) {
    this.baseX = this.x = x;
    this.baseY = this.y = y;
    this.r = r;
    this.offsetX = random(1000);
    this.offsetY = random(1000);
    this.targetX = x;
    this.targetY = y;
    this.vx = 0;
    this.vy = 0;
    this.moveMode = false;
    this.scaleX = 1;
    this.scaleY = 1;
    
    // 검은색 시작
    this.cr = 0; this.cg = 0; this.cb = 0;
    // 목표색 변수
    this.tr = 0; this.tg = 0; this.tb = 0;
    
    this.spikeLength = 0;
    this.isHovered = false; // 호버 유무 체크 변수
  }

  // 마우스가 원 영역 내에 있는지 판단하는 함수
  checkHover(mx, my) {
    if (scene2) return; // 장면2에서는 호버 효과 끔
    let d = dist(mx, my, this.x, this.y);
    if (d < this.r / 2) {
      this.isHovered = true;
      // [기획반영] 마우스가 올라가면 장면2의 색(갈색)으로 타겟 설정
      this.tr = 138; this.tg = 108; this.tb = 84;
    } else {
      this.isHovered = false;
      // 마우스가 벗어나면 다시 검은색으로 복귀
      this.tr = 0; this.tg = 0; this.tb = 0;
    }
  }

  moveTo(x, y) {
    this.targetX = x;
    this.targetY = y;
    this.moveMode = true;
    this.tr = 138; this.tg = 108; this.tb = 84; // 확실히 갈색 고정
  }

  update() {
    // lerp를 사용해 색상을 부드럽게 스무딩 변환 (호버/선택 모션 극대화)
    this.cr = lerp(this.cr, this.tr, 0.1);
    this.cg = lerp(this.cg, this.tg, 0.1);
    this.cb = lerp(this.cb, this.tb, 0.1);

    if (scene2 && millis() - scene2StartTime > 1000) {
      this.spikeLength += 0.16;
    }

    if (!this.moveMode) {
      this.idleMotion();
    } else {
      this.moveMotion();
    }
  }

  idleMotion() {
    this.x = this.baseX + map(noise(this.offsetX), 0, 1, -15, 15);
    this.y = this.baseY + map(noise(this.offsetY), 0, 1, -15, 15);
    this.offsetX += 0.01;
    this.offsetY += 0.01;
  }

  moveMotion() {
    const spring = 0.06;
    const damping = 0.78;

    this.vx += (this.targetX - this.x) * spring;
    this.vy += (this.targetY - this.y) * spring;
    this.vx *= damping;
    this.vy *= damping;
    this.x += this.vx;
    this.y += this.vy;

    let speed = abs(this.vx);
    this.scaleX = lerp(this.scaleX, 1 + speed * 0.025, 0.18);
    this.scaleY = lerp(this.scaleY, 1 - speed * 0.018, 0.18);
    this.scaleX = lerp(this.scaleX, 1, 0.08);
    this.scaleY = lerp(this.scaleY, 1, 0.08);
  }

  drawSpikes() {
    fill(138, 108, 84);
    noStroke();
    for (let a = 0; a < TWO_PI; a += PI / 12) {
      let innerR = this.r * 0.48;
      let outerR = innerR + this.spikeLength;
      let spread = 0.28;
      let x1 = cos(a - spread) * innerR;
      let y1 = sin(a - spread) * innerR;
      let x2 = cos(a + spread) * innerR;
      let y2 = sin(a + spread) * innerR;
      let x3 = cos(a) * outerR;
      let y3 = sin(a) * outerR;
      triangle(x1, y1, x2, y2, x3, y3);
    }
  }

  display() {
    if (exploded || cracked || timeOutSuccess) return;

    push();
    translate(this.x, this.y);
    scale(this.scaleX, this.scaleY);

    if (scene2) {
      this.drawSpikes();
    }

    if (warningClose && frameCount % 24 < 12) {
      fill(255, 120, 120);
    } else if (warningFar && frameCount % 24 < 12) {
      fill(120, 180, 255);
    } else {
      fill(this.cr, this.cg, this.cb);
    }

    noStroke();
    ellipse(0, 0, this.r);
    pop();
  }
}

class AppearingBlob {
  constructor(x, y, r) {
    this.x = x;
    this.y = y;
    this.targetX = x;
    this.r = r;
    this.scaleValue = 0;
    this.cr = 138; this.cg = 108; this.cb = 84; // 처음부터 갈색 생성
    this.spikeLength = 0;
  }

  update() {
    this.scaleValue = lerp(this.scaleValue, 1, 0.08);
    this.x = lerp(this.x, this.targetX, 0.06);

    if (scene2 && millis() - scene2StartTime > 1000) {
      this.spikeLength += 0.16;
    }
  }

  drawSpikes() {
    fill(138, 108, 84);
    noStroke();
    for (let a = 0; a < TWO_PI; a += PI / 12) {
      let innerR = this.r * 0.48;
      let outerR = innerR + this.spikeLength;
      let spread = 0.28;
      let x1 = cos(a - spread) * innerR;
      let y1 = sin(a - spread) * innerR;
      let x2 = cos(a + spread) * innerR;
      let y2 = sin(a + spread) * innerR;
      let x3 = cos(a) * outerR;
      let y3 = sin(a) * outerR;
      triangle(x1, y1, x2, y2, x3, y3);
    }
  }

  display() {
    if (exploded || cracked || timeOutSuccess) return;

    push();
    translate(this.x, this.y);
    scale(this.scaleValue);

    if (scene2) {
      this.drawSpikes();
    }

    if (warningClose && frameCount % 24 < 12) {
      fill(255, 120, 120);
    } else if (warningFar && frameCount % 24 < 12) {
      fill(120, 180, 255);
    } else {
      fill(this.cr, this.cg, this.cb);
    }

    noStroke();
    ellipse(0, 0, this.r);
    pop();
  }
}

class Particle {
  constructor(x, y, angle, speed) {
    this.x = x;
    this.y = y;
    this.vx = cos(angle) * speed;
    this.vy = sin(angle) * speed;
    this.size = random(6, 20);
    this.rotation = random(TWO_PI);
    this.rotationSpeed = random(-0.1, 0.1);
    this.alpha = 255;
  }

  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.rotation += this.rotationSpeed;
    this.alpha -= 3;
  }

  display() {
    push();
    translate(this.x, this.y);
    rotate(this.rotation);
    noStroke();
    fill(138, 108, 84, this.alpha);
    rectMode(CENTER);
    rect(0, 0, this.size, this.size);
    pop();
  }
}

function createExplosion() {
  for (let i = 0; i < 80; i++) {
    particles.push(new Particle(random(-80, 80), random(-40, 40), random(TWO_PI), random(4, 12)));
  }
}

function createCrack() {
  for (let i = 0; i < 60; i++) {
    let side = random() < 0.5 ? -1 : 1;
    particles.push(new Particle(side * random(100, 300), random(-100, 100), side === -1 ? PI : 0, random(2, 8)));
  }
}

// [기획반영] 5. retry를 누르면 완벽하게 1단계(초기 화면)로 복구
function resetScene() {
  blobs = [];
  particles = [];
  exploded = false;
  cracked = false;
  selecting = false;
  scene2 = false;
  selectedBlob = null;
  newBlob = null;
  
  // 타이머 및 성공 상태만 초기화
  connectionStartTime = 0;
  timeOutSuccess = false;

  // [수정] 보드가 연결된 상태를 유지하므로 안내 문구도 친절하게 유지
  if (port && port.readable) {
    document.getElementById('serial-guide').style.color = '#00aa50';
    document.getElementById('serial-guide').innerHTML = '✅ 보드 연결 유지 중! 다시 원을 클릭하면 시작합니다. (현재 센서값: <span id="debug-val">' + Math.round(sensorDistance) + '</span>cm)';
  } else {
    document.getElementById('serial-guide').style.color = '#000000';
    document.getElementById('serial-guide').innerHTML = '💡 화면을 클릭하여 ESP32 보드를 연결하세요. (현재 센서값: <span id="debug-val">--</span>cm)';
  }

  // ❌ 원래 있던 port.close()와 reader = null 코드를 과감히 삭제하여 파이프라인을 유지합니다!

  createScene1();
  resetButton.hide();
}

function createScene1() {
  for (let i = 0; i < 30; i++) {
    blobs.push(new Blob(random(-width / 2 + 50, width / 2 - 50), random(-height / 2 + 50, height / 2 - 50), random(35, 70)));
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}