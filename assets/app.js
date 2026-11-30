
function toggleDark(){var d=document.body.classList.toggle('dark');localStorage.setItem('nb-dark',d?'1':'0');}
if(localStorage.getItem('nb-dark')==='1')document.body.classList.add('dark');
