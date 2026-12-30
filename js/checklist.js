
(function(){'use strict';
var modal=document.getElementById('attach-modal');
function open(){modal.hidden=false;modal.classList.add('visible');modal.removeAttribute('aria-hidden');document.getElementById('attach-cancel').focus();}
function close(){modal.classList.remove('visible');modal.hidden=true;modal.setAttribute('aria-hidden','true');document.getElementById('attach-btn').focus();}
document.getElementById('attach-btn').addEventListener('click',open);
document.getElementById('attach-cancel').addEventListener('click',close);
modal.addEventListener('click',function(e){if(e.target===modal)close();});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&modal.classList.contains('visible'))close();});
document.getElementById('checklist-form').addEventListener('submit',function(e){e.preventDefault();});
})();
