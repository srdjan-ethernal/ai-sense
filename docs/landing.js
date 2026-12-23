const menuButton=document.querySelector('.menu-toggle');
const navigation=document.querySelector('#primary-nav');
const narrow=window.matchMedia('(max-width: 620px)');
function closeMenu(){
  menuButton.setAttribute('aria-expanded','false');
  menuButton.setAttribute('aria-label','Open navigation');
  navigation.classList.toggle('nav-collapsed',narrow.matches);
}
menuButton.hidden=false;
closeMenu();
narrow.addEventListener('change',closeMenu);
menuButton.addEventListener('click',()=>{
  const expanded=menuButton.getAttribute('aria-expanded')!=='true';
  menuButton.setAttribute('aria-expanded',String(expanded));
  menuButton.setAttribute('aria-label',expanded?'Close navigation':'Open navigation');
  navigation.classList.toggle('nav-collapsed',!expanded);
});
navigation.addEventListener('click',event=>{if(event.target.closest('a'))closeMenu();});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&menuButton.getAttribute('aria-expanded')==='true'){
    closeMenu();menuButton.focus();
  }
});
const video=document.querySelector('#overview-video');
const playButton=document.querySelector('.play-cover');
const mediaError=document.querySelector('.media-error');
playButton.hidden=false;
playButton.addEventListener('click',async()=>{
  try{await video.play();video.focus();}catch{playButton.hidden=true;mediaError.hidden=false;}
});
video.addEventListener('play',()=>{playButton.hidden=true;mediaError.hidden=true;});
video.addEventListener('pause',()=>{playButton.hidden=false;});
video.addEventListener('ended',()=>{playButton.hidden=false;});
video.addEventListener('error',()=>{playButton.hidden=true;mediaError.hidden=false;});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!video.paused)video.pause();});
document.querySelector('#year').textContent=String(new Date().getFullYear());
