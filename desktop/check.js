// Compiled into the local WebView2 test build only.
if (location.hostname==='course-sandbox.test' && performance.getEntriesByType('navigation')[0].type!=='reload') {
  queue.start([
    {course:'31100120',category:'体育分项',section:'',teacher:'林老师',day:'',hours:'',autoFill:true},
    {course:'32000120',category:'学科基础专业课程',section:'',teacher:'周老师',day:'二',hours:'11-13',autoFill:true},
    {course:'39850000',category:'通识课程',section:'',teacher:'陈老师',day:'二',hours:'11-13',autoFill:true}
  ],Date.now()+1100,false,true);
} else if (location.hostname==='course-sandbox.test') {
  document.querySelector('#simulateConfirm').checked=true;
  const wait=setInterval(()=>{
    if(document.querySelector('#records').children.length!==3 || !$('#cancel').hidden) return;
    clearInterval(wait);
    document.querySelector('#courses').dataset.release='3';
    queue.start([{course:'12101010',category:'学科基础专业课程',section:'01',teacher:'黄松',autoFill:true}],
      Date.now(),false,false,true);
  },100);
}
