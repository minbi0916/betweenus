const express = require('express');
const path = require('path');

const app = express();
const PORT = 3000;

// 1. 현재 폴더의 모든 파일(html, js, css 등)을 브라우저에 그대로 공개
app.use(express.static(path.join(__dirname, '/')));

// 2. http://localhost:3000 접속 시 index.html을 정확하게 전송 (따옴표 버그 수정)
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// 3. 서버 실행
app.listen(PORT, () => {
  console.log(`🚀 서버가 성공적으로 열렸습니다! 접속 주소: http://localhost:${PORT}`);
});

// npm start 또는 node server.js 실행!
// ctrl + c 서버 끄기
// nodemon , npm install --save nodemon, socket.io, ...