const socket = typeof io === 'function' ? io(window.MIMO_BACKEND_URL || window.location.origin, { transports: ['websocket','polling'] }) : null;
if (!socket) { document.getElementById('status').textContent = 'Socket.IO client could not load. Check your connection.'; throw new Error('Socket.IO unavailable'); }
const $ = id => document.getElementById(id);
let stream = null, peer = null, room = null;
let pendingCandidates = [];
const config = {iceServers:[{urls:'stun:stun.l.google.com:19302'}]};
const status = text => $('status').textContent = text;
async function camera() {
  if (stream && stream.getTracks().every(t=>t.readyState==='live')) return stream;
  stream = await navigator.mediaDevices.getUserMedia({video:true,audio:false});
  $('local').srcObject = stream;
  return stream;
}
function closePeer() {
  if(peer) {peer.onicecandidate=null;peer.ontrack=null;peer.close();peer=null;}
  pendingCandidates=[];
  $('remote').srcObject=null;
}
function endRoom(emit=true) {
  if(emit && room) socket.emit('leave-room');
  room=null;closePeer();
  if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
  $('local').srcObject=null;
  $('code').textContent='—';
  $('leave').disabled=true;
  $('message').disabled=true;$('send').disabled=true;
  $('create').disabled=false;$('join').disabled=false;
  status('Ready to connect.');
}
async function preparePeer() {
  await camera();
  closePeer();
  peer=new RTCPeerConnection(config);
  stream.getTracks().forEach(track=>peer.addTrack(track,stream));
  peer.onicecandidate=e=>{if(e.candidate)socket.emit('signal',{type:'candidate',candidate:e.candidate});};
  peer.ontrack=e=>{$('remote').srcObject=e.streams[0];status('Connected ♡');};
  peer.onconnectionstatechange=()=>{if(peer && ['failed','disconnected'].includes(peer.connectionState))status('Connection '+peer.connectionState+'. Try reconnecting.');};
}
async function flushCandidates(){
  if(!peer || !peer.remoteDescription) return;
  for(const c of pendingCandidates.splice(0))await peer.addIceCandidate(c);
}
async function enter(kind) {
  try {
    await camera();
    const result=await new Promise(resolve=>kind==='create'?socket.emit('create-room',resolve):socket.emit('join-room',$('joinCode').value,resolve));
    if(!result.ok) {status(result.error);return;}
    room=result.code;$('code').textContent=room;
    $('leave').disabled=false;$('message').disabled=false;$('send').disabled=false;
    $('create').disabled=true;$('join').disabled=true;
    status('Waiting for your friend...');
  }catch(e){status('Camera unavailable: '+e.message);}
}
$('create').onclick=()=>enter('create');
$('join').onclick=()=>enter('join');
$('leave').onclick=()=>endRoom();
socket.on('peer-ready',async ({initiator})=>{
  try {
    await preparePeer();
    status('Connecting cameras...');
    if(initiator){const offer=await peer.createOffer();await peer.setLocalDescription(offer);socket.emit('signal',{type:'offer',sdp:peer.localDescription});}
  }catch(e){status('Connection error: '+e.message);}
});
socket.on('signal',async payload=>{
  try {
    if(payload.type==='offer') {
      if(!peer)await preparePeer();
      await peer.setRemoteDescription(payload.sdp);
      await flushCandidates();
      const answer=await peer.createAnswer();await peer.setLocalDescription(answer);
      socket.emit('signal',{type:'answer',sdp:peer.localDescription});
    } else if(payload.type==='answer'){
      if(!peer)return;
      await peer.setRemoteDescription(payload.sdp);
      await flushCandidates();
    }else if(payload.type==='candidate'){
      if(!peer || !peer.remoteDescription)pendingCandidates.push(payload.candidate);
      else await peer.addIceCandidate(payload.candidate);
    }
  }catch(e){status('WebRTC signaling error: '+e.message);}
});
socket.on('peer-left',()=>{closePeer();status('Your friend left. Waiting for another player...');});
socket.on('disconnect',()=>{if(room)endRoom(false);status('Server disconnected. Refresh to reconnect.');});
$('chatForm').onsubmit=e=>{e.preventDefault();if(!room)return;const t=$('message').value.trim();if(t){socket.emit('chat',t);$('message').value='';}};
socket.on('chat',({sender,text})=>{const div=document.createElement('div');div.className='message';div.textContent=(sender===socket.id?'You: ':'Friend: ')+text;$('messages').appendChild(div);$('messages').scrollTop=$('messages').scrollHeight;});
window.addEventListener('beforeunload',()=>{if(stream)stream.getTracks().forEach(t=>t.stop());});
