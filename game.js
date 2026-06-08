import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, set, get, update, onValue, push, remove, off }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

// ===== FIREBASE =====
const firebaseConfig = {
  apiKey: "AIzaSyD6hQyccpE3zWFIAJqb0CNjCQDphSSkhLQ",
  authDomain: "imposter-game-a52fe.firebaseapp.com",
  databaseURL: "https://imposter-game-a52fe-default-rtdb.firebaseio.com",
  projectId: "imposter-game-a52fe",
  storageBucket: "imposter-game-a52fe.firebasestorage.app",
  messagingSenderId: "780526330553",
  appId: "1:780526330553:web:c8deff5771d5b117a13168",
  measurementId: "G-QLR98CHCK1"
};
const app = initializeApp(firebaseConfig);
const db  = getDatabase(app);

// ===== WORD LIST =====
const WORDS = [
  'รถ','เครื่องบิน','กล้วย','โต๊ะ','ปากกา','ไก่','หมู','แมว','หมา','ปลา',
  'โรงเรียน','บ้าน','ห้างสรรพสินค้า','โรงพยาบาล','ตลาด','วัด','ธนาคาร',
  'โทรศัพท์','คอมพิวเตอร์','รองเท้า','เสื้อ','กางเกง','หมวก','กระเป๋า',
  'ช้อน','ส้อม','ชาม','แก้ว','จาน','ถุง','ข้าว','น้ำ','เบียร์','กาแฟ',
  'ต้นไม้','ดอกไม้','หิน','ทะเล','ภูเขา','แม่น้ำ','ฝน','ดาว','พระอาทิตย์',
  'สมุด','หนังสือ','ดินสอ','ยางลบ','กรรไกร','เทป','กาว','ไม้บรรทัด',
  'จักรยาน','มอเตอร์ไซค์','เรือ','รถไฟ','ลิฟต์','บันได','ประตู','หน้าต่าง',
  'พัดลม','แอร์','ตู้เย็น','เตาอบ','ไมโครเวฟ','โทรทัศน์','วิทยุ',
  'ดอกไม้','ลูกบอล','กีตาร์','เปียโน','หมวก','นาฬิกา','กล้อง','แว่นตา'
];

// ===== STATE =====
let myName = '', myId = '', roomCode = '', isHost = false;
let roomRef = null, roomListener = null;
let myRole = '', myWord = '';
let hasConfirmedRole = false, allRolesConfirmed = false;
let myVote = '';
let timerInterval = null, timerSeconds = 30;
let pendingListeners = [];
let countdownInterval = null;

// ===== HELPERS =====
const $ = id => document.getElementById(id);
const generateId = () => Math.random().toString(36).substr(2, 9);
const generateRoomCode = () => Math.floor(100000 + Math.random() * 900000).toString();
const getRandom = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => [...arr].sort(() => Math.random() - 0.5);

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}

function showToast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

function spawnConfetti() {
  const el = document.createElement('div');
  el.className = 'confetti';
  document.body.appendChild(el);
  const colors = ['#3b82f6','#93c5fd','#818cf8','#6ee7b7','#f9a8d4','#fde68a','#fb923c'];
  for(let i = 0; i < 60; i++) {
    const p = document.createElement('div');
    p.className = 'confetti-piece';
    p.style.cssText = `
      left: ${Math.random()*100}%;
      background: ${colors[Math.floor(Math.random()*colors.length)]};
      width: ${6+Math.random()*8}px;
      height: ${6+Math.random()*8}px;
      border-radius: ${Math.random()>0.5?'50%':'3px'};
      animation-duration: ${1.5+Math.random()*2}s;
      animation-delay: ${Math.random()*0.8}s;
    `;
    el.appendChild(p);
  }
  setTimeout(() => el.remove(), 4000);
}

// ===== COUNTDOWN RING =====
const CIRC = 2 * Math.PI * 36; // r=36
function updateCountdownRing(val, max) {
  $('countdownNum').textContent = val;
  const progress = $('cdProgress');
  if(progress) {
    const offset = CIRC * (1 - val / max);
    progress.style.strokeDashoffset = offset;
  }
}

// ===== NAME =====
window.submitName = function() {
  const name = $('nameInput').value.trim();
  if(!name) { showToast('กรุณาใส่ชื่อก่อนนะ 😊'); return; }
  myName = name;
  myId   = generateId();
  $('lobbyCreate').style.display = 'block';
  showScreen('lobbyScreen');
};

// ===== CREATE ROOM =====
window.createRoom = async function() {
  roomCode = generateRoomCode();
  isHost   = true;
  const maxP = parseInt($('maxPlayersSelect').value);
  roomRef = ref(db, 'rooms/' + roomCode);
  await set(roomRef, {
    host: myId, maxPlayers: maxP, status: 'waiting',
    players: { [myId]: { name: myName, id: myId } },
    createdAt: Date.now()
  });
  enterRoom(roomCode, maxP);
};

// ===== JOIN ROOM =====
window.joinRoom = async function() {
  const code = $('roomCodeInput').value.trim();
  if(code.length !== 6) { showToast('รหัสห้องต้อง 6 หลักนะ!'); return; }
  const snap = await get(ref(db, 'rooms/' + code));
  if(!snap.exists())              { showToast('ไม่พบห้องนี้ 😢'); return; }
  const data = snap.val();
  if(data.status !== 'waiting')   { showToast('เกมเริ่มไปแล้ว!'); return; }
  const players = data.players || {};
  if(Object.keys(players).length >= data.maxPlayers) { showToast('ห้องเต็มแล้ว!'); return; }
  if(Object.values(players).map(p=>p.name).includes(myName)) { showToast('ชื่อนี้มีแล้วในห้อง!'); return; }
  roomCode = code; isHost = false;
  await update(ref(db, 'rooms/' + roomCode + '/players'), { [myId]: { name: myName, id: myId } });
  enterRoom(roomCode, data.maxPlayers);
};

// ===== ENTER ROOM =====
function enterRoom(code, maxP) {
  roomCode = code;
  $('displayRoomCode').textContent = code;
  $('maxPlayersDisplay').textContent = maxP;
  roomRef = ref(db, 'rooms/' + roomCode);

  if(roomListener) off(roomRef, 'value', roomListener);
  roomListener = onValue(roomRef, snap => {
    if(!snap.exists()) { showToast('ห้องถูกลบแล้ว'); showScreen('lobbyScreen'); return; }
    const data  = snap.val();
    const players = data.players || {};
    const count = Object.keys(players).length;
    $('playerCountDisplay').textContent = count;
    $('maxPlayersDisplay').textContent  = data.maxPlayers;

    const list = $('roomPlayersList');
    list.innerHTML = '';
    Object.values(players).forEach(p => {
      const chip = document.createElement('div');
      chip.className = 'player-chip';
      chip.innerHTML = `<span class="dot"></span>${p.name}${p.id===data.host?' 👑':''}`;
      list.appendChild(chip);
    });

    const startBtn = $('startBtn');
    if(isHost && count >= 3) {
      startBtn.disabled = false;
      $('waitingInfo').textContent = '✨ พร้อมเริ่มได้แล้ว!';
    } else {
      startBtn.disabled = true;
      $('waitingInfo').innerHTML = count < 3
        ? `รอผู้เล่นอีก ${3-count} คน<span class="waiting-dots"></span>`
        : `รอผู้เล่นเพิ่มเติม<span class="waiting-dots"></span>`;
    }

    if(data.status === 'role_reveal' && data.gameData) {
      off(roomRef, 'value', roomListener);
      roomListener = null;
      initGameData(data.gameData);
    }
  });
  showScreen('roomScreen');
}

window.copyCode = function() {
  navigator.clipboard.writeText(roomCode).then(() => showToast('📋 คัดลอกรหัสแล้ว!'));
};

window.leaveRoom = async function() {
  if(roomListener) off(roomRef, 'value', roomListener);
  await remove(ref(db, 'rooms/' + roomCode + '/players/' + myId));
  if(isHost) await remove(ref(db, 'rooms/' + roomCode));
  roomCode = ''; isHost = false; roomRef = null;
  showScreen('lobbyScreen');
};

// ===== START GAME =====
window.startGame = async function() {
  const snap = await get(ref(db, 'rooms/' + roomCode));
  const data  = snap.val();
  const players = Object.values(data.players || {});
  if(players.length < 3) { showToast('ต้องมีอย่างน้อย 3 คน!'); return; }

  const word     = getRandom(WORDS);
  const shuffled = shuffle(players);
  const impIdx   = Math.floor(Math.random() * shuffled.length);
  const roles    = {};
  shuffled.forEach((p, i) => {
    roles[p.id] = { name: p.name, id: p.id, role: i===impIdx?'imposter':'word', order: i+1 };
  });

  await update(ref(db, 'rooms/' + roomCode), {
    status: 'role_reveal',
    gameData: {
      word, roles,
      playerOrder: shuffled.map(p => p.id),
      currentTurnIndex: 0, currentRound: 1, totalRounds: 4,
      phase: 'role_reveal', confirmedRoles: {}, votes: {}
    }
  });
};

// ===== INIT GAME DATA =====
function initGameData(gd) {
  const roleData = gd.roles[myId];
  myRole = roleData.role;
  myWord = gd.word;

  $('rolePlayerName').textContent = '👤 ' + myName;
  if(myRole === 'imposter') {
    $('roleBadge').textContent  = '🔪 IMPOSTER';
    $('roleBadge').className    = 'role-badge imposter';
    $('roleWord').textContent   = '???';
    $('roleHint').textContent   = 'คุณไม่รู้คำ! สังเกตคำใบ้จากคนอื่นแล้วแกล้งทำเป็นรู้';
  } else {
    $('roleBadge').textContent  = '✅ ทีม';
    $('roleBadge').className    = 'role-badge word';
    $('roleWord').textContent   = myWord;
    $('roleHint').textContent   = 'จำคำนี้ไว้! ใบ้โดยไม่พูดคำนี้ตรงๆ';
  }

  showScreen('roleScreen');
  listenForGameUpdates(gd);
  startRoleCountdown();
}

// ===== ROLE COUNTDOWN =====
function startRoleCountdown() {
  let secs = 5;
  const cdProgress = $('cdProgress');
  if(cdProgress) {
    cdProgress.style.strokeDasharray  = CIRC;
    cdProgress.style.strokeDashoffset = 0;
  }
  updateCountdownRing(secs, 5);

  clearInterval(countdownInterval);
  countdownInterval = setInterval(async () => {
    secs--;
    updateCountdownRing(secs, 5);
    if(secs <= 0) {
      clearInterval(countdownInterval);
      if(!hasConfirmedRole) {
        hasConfirmedRole = true;
        await update(ref(db, 'rooms/' + roomCode + '/gameData/confirmedRoles'), { [myId]: true });
        const snap = await get(ref(db, 'rooms/' + roomCode));
        const gd   = snap.val().gameData;
        const allConfirmed = Object.keys(gd.confirmedRoles||{}).length >= Object.keys(gd.roles).length;
        if(allConfirmed && isHost) {
          await update(ref(db, 'rooms/' + roomCode + '/gameData'), { phase:'chat', currentTurnIndex:0, currentRound:1 });
        }
      }
    }
  }, 1000);
}

// ===== LISTEN GAME UPDATES =====
function listenForGameUpdates() {
  const gRef = ref(db, 'rooms/' + roomCode + '/gameData');
  const fn = onValue(gRef, async snap => {
    if(!snap.exists()) return;
    const gd = snap.val();
    if(gd.phase === 'chat' && !allRolesConfirmed) {
      allRolesConfirmed = true;
      off(gRef, 'value', fn);
      startChatPhase(gd);
    } else if(gd.phase === 'role_reveal' && isHost && gd.confirmedRoles) {
      const confirmed = Object.keys(gd.confirmedRoles||{}).length;
      if(confirmed >= Object.keys(gd.roles).length) {
        await update(ref(db, 'rooms/' + roomCode + '/gameData'), { phase:'chat', currentTurnIndex:0, currentRound:1 });
      }
    } else if(gd.phase === 'vote') {
      off(gRef, 'value', fn);
      startVotePhase(gd);
    } else if(gd.phase === 'result') {
      off(gRef, 'value', fn);
      showResult(gd);
    }
  });
  pendingListeners.push({ ref: gRef, fn });
}

// ===== CHAT PHASE =====
function startChatPhase(gd) {
  showScreen('gameScreen');
  $('chatBox').innerHTML = '';
  addSystemMsg('🎮 เกมเริ่มแล้ว! แต่ละคนผลัดกันใบ้คำ 30 วินาที');
  listenToChat();
  listenToTurnChanges();
}

function listenToChat() {
  const chatRef = ref(db, 'rooms/' + roomCode + '/chat');
  const fn = onValue(chatRef, snap => {
    if(!snap.exists()) return;
    const box = $('chatBox');
    box.innerHTML = '';
    Object.values(snap.val()).sort((a,b)=>a.ts-b.ts).forEach(m => {
      if(m.system) { addSystemMsg(m.text); return; }
      const div = document.createElement('div');
      div.className = 'chat-msg';
      div.innerHTML = `<div class="sender">${m.sender}</div><div class="bubble">${m.text}</div>`;
      box.appendChild(div);
    });
    box.scrollTop = box.scrollHeight;
  });
  pendingListeners.push({ ref: chatRef, fn });
}

function listenToTurnChanges() {
  const gRef = ref(db, 'rooms/' + roomCode + '/gameData');
  const fn = onValue(gRef, snap => {
    if(!snap.exists()) return;
    const gd = snap.val();
    if(gd.phase === 'vote') { off(gRef,'value',fn); startVotePhase(gd); return; }
    if(gd.phase !== 'chat') return;
    updateTurnUI(gd);
  });
  pendingListeners.push({ ref: gRef, fn });
}

function updateTurnUI(gd) {
  const idx     = gd.currentTurnIndex;
  const round   = gd.currentRound;
  const order   = gd.playerOrder;
  const roles   = gd.roles;
  const curId   = order[idx];
  const curName = roles[curId].name;

  $('roundDisplay').textContent      = round;
  $('currentPlayerName').textContent = curName;
  $('turnNumberBadge').textContent   = roles[curId].order;

  const orderList = $('playerOrderList');
  orderList.innerHTML = '';
  order.forEach((pid, i) => {
    const chip = document.createElement('div');
    chip.className = 'order-chip' + (i===idx?' active':'');
    chip.innerHTML = `<span class="num">${roles[pid].order}</span>${roles[pid].name}`;
    orderList.appendChild(chip);
  });

  const isMyTurn = curId === myId;
  $('inputRow').style.display      = isMyTurn ? 'flex' : 'none';
  $('waitingBanner').style.display = isMyTurn ? 'none' : 'block';
  $('waitingForName').textContent  = curName;

  if(isMyTurn) {
    startGameTimer();
    $('chatInput').focus();
  } else {
    clearInterval(timerInterval);
    $('timerDisplay').textContent = '';
    $('timerBar').style.width = '100%';
    $('timerBar').classList.remove('urgent');
    $('timerDisplay').classList.remove('urgent');
  }
}

function startGameTimer() {
  clearInterval(timerInterval);
  timerSeconds = 30;
  const bar = $('timerBar');
  bar.style.width = '100%';
  bar.classList.remove('urgent');
  $('timerDisplay').textContent = '⏱ 30';
  $('timerDisplay').classList.remove('urgent');

  timerInterval = setInterval(async () => {
    timerSeconds--;
    bar.style.width = (timerSeconds / 30 * 100) + '%';
    $('timerDisplay').textContent = `⏱ ${timerSeconds}`;
    if(timerSeconds <= 10) {
      bar.classList.add('urgent');
      $('timerDisplay').classList.add('urgent');
    }
    if(timerSeconds <= 0) {
      clearInterval(timerInterval);
      await push(ref(db,'rooms/'+roomCode+'/chat'), { sender:myName, text:'[หมดเวลา ⏰]', ts:Date.now(), system:false });
      await advanceTurn();
    }
  }, 1000);
}

window.sendChat = async function() {
  const input = $('chatInput');
  const text  = input.value.trim();
  if(!text) return;
  input.value = '';
  clearInterval(timerInterval);
  await push(ref(db,'rooms/'+roomCode+'/chat'), { sender:myName, text, ts:Date.now(), system:false });
  await advanceTurn();
};

async function advanceTurn() {
  const snap = await get(ref(db,'rooms/'+roomCode+'/gameData'));
  const gd   = snap.val();
  let idx    = gd.currentTurnIndex;
  let round  = gd.currentRound;
  idx++;
  if(idx >= gd.playerOrder.length) { idx = 0; round++; }

  if(round > gd.totalRounds) {
    await push(ref(db,'rooms/'+roomCode+'/chat'), { sender:'', text:`🗳️ ครบ ${gd.totalRounds} รอบ! ถึงเวลาโหวตแล้ว!`, ts:Date.now(), system:true });
    await update(ref(db,'rooms/'+roomCode+'/gameData'), { phase:'vote' });
  } else {
    if(idx === 0) {
      await push(ref(db,'rooms/'+roomCode+'/chat'), { sender:'', text:`🔄 เริ่มรอบที่ ${round}!`, ts:Date.now(), system:true });
    }
    await update(ref(db,'rooms/'+roomCode+'/gameData'), { currentTurnIndex:idx, currentRound:round });
  }
}

function addSystemMsg(text) {
  const box = $('chatBox');
  const div = document.createElement('div');
  div.className = 'chat-msg system';
  div.innerHTML = `<div class="bubble">${text}</div>`;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

// ===== VOTE PHASE =====
function startVotePhase(gd) {
  clearInterval(timerInterval);
  showScreen('voteScreen');
  myVote = '';
  const roles = gd.roles;
  const list  = $('voteList');
  list.innerHTML = '';

  Object.entries(roles).forEach(([pid, p]) => {
    if(pid === myId) return;
    const card = document.createElement('div');
    card.className  = 'vote-card';
    card.id         = 'vcard_' + pid;
    card.innerHTML  = `<span>🎭 ${p.name}</span><span class="vote-count" id="vc_${pid}">0 โหวต</span>`;
    card.onclick    = () => selectVote(pid);
    list.appendChild(card);
  });

  $('confirmVoteBtn').style.display = 'block';
  $('confirmVoteBtn').disabled      = true;
  $('voteWaitInfo').textContent     = '';

  const vRef = ref(db,'rooms/'+roomCode+'/gameData/votes');
  const fn = onValue(vRef, snap => {
    const votes  = snap.val() || {};
    const counts = {};
    Object.values(votes).forEach(v => { counts[v]=(counts[v]||0)+1; });
    Object.entries(roles).forEach(([pid]) => {
      const el = $('vc_'+pid);
      if(el) el.textContent = (counts[pid]||0) + ' โหวต';
    });
    const total = Object.keys(votes).length;
    $('voteWaitInfo').textContent = `โหวตแล้ว ${total}/${Object.keys(roles).length} คน`;
    if(total >= Object.keys(roles).length && isHost) {
      off(vRef,'value',fn);
      calculateResult(votes, gd);
    }
  });
  pendingListeners.push({ ref: vRef, fn });
}

function selectVote(pid) {
  myVote = pid;
  document.querySelectorAll('.vote-card').forEach(c => c.classList.remove('selected'));
  $('vcard_'+pid)?.classList.add('selected');
  $('confirmVoteBtn').disabled = false;
}

window.confirmVote = async function() {
  if(!myVote) return;
  $('confirmVoteBtn').disabled     = true;
  $('confirmVoteBtn').textContent  = '✅ โหวตแล้ว!';
  await update(ref(db,'rooms/'+roomCode+'/gameData/votes'), { [myId]: myVote });
};

async function calculateResult(votes, gd) {
  const counts   = {};
  Object.values(votes).forEach(v => { counts[v]=(counts[v]||0)+1; });
  const maxVotes = Math.max(...Object.values(counts));
  const topVoted = Object.entries(counts).filter(([,v])=>v===maxVotes).map(([k])=>k);

  const impEntry = Object.entries(gd.roles).find(([,r])=>r.role==='imposter');
  const outcome  = topVoted.length>1 ? 'tie'
                 : topVoted[0]===impEntry[0] ? 'imposter_lose' : 'imposter_win';

  await update(ref(db,'rooms/'+roomCode+'/gameData'), {
    phase:'result', outcome,
    imposterId:   impEntry[0],
    imposterName: impEntry[1].name
  });
}

// ===== RESULT =====
function showResult(gd) {
  showScreen('resultScreen');
  $('revealWord').textContent       = gd.word;
  $('imposterNameReveal').textContent = gd.imposterName;

  if(gd.outcome === 'tie') {
    $('resultEmoji').textContent = '🤝';
    $('resultTitle').textContent = 'เสมอ!';
    $('resultTitle').className   = 'result-title tie';
    $('resultSub').textContent   = 'โหวตเสมอกัน — ไม่มีผู้ชนะในรอบนี้';
  } else if(gd.outcome === 'imposter_lose') {
    $('resultEmoji').textContent = '🎉';
    $('resultTitle').textContent = 'IMPOSTER LOSE!';
    $('resultTitle').className   = 'result-title lose';
    $('resultSub').textContent   = 'ทีมจับ Imposter ได้สำเร็จ!';
    spawnConfetti();
  } else {
    $('resultEmoji').textContent = '😈';
    $('resultTitle').textContent = 'IMPOSTER WIN!';
    $('resultTitle').className   = 'result-title win';
    $('resultSub').textContent   = 'Imposter หลอกทุกคนได้สำเร็จ!';
  }
}

// ===== BACK TO ROOM =====
window.backToRoom = async function() {
  pendingListeners.forEach(({ref:r,fn}) => off(r,'value',fn));
  pendingListeners = [];
  hasConfirmedRole = false; allRolesConfirmed = false;
  myRole = ''; myWord = ''; myVote = '';
  clearInterval(timerInterval);
  clearInterval(countdownInterval);

  if(isHost) {
    await remove(ref(db,'rooms/'+roomCode+'/chat'));
    await remove(ref(db,'rooms/'+roomCode+'/gameData'));
    await update(ref(db,'rooms/'+roomCode), { status:'waiting' });
  }

  const snap = await get(ref(db,'rooms/'+roomCode));
  if(!snap.exists()) { showScreen('lobbyScreen'); return; }
  enterRoom(roomCode, snap.val().maxPlayers);
};
