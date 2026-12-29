<template>
<svg class="library-mark" viewBox="0 0 260 160" fill="none" aria-hidden="true">
 <g stroke="currentColor" stroke-width="1.1" stroke-linecap="round">
  <g opacity=".6">
   <path d="M57 139v-22M54 136q-8-2-6-10-7-9 1-13 0-10 7-10 7 0 7 10 9 3 4 12 3 9-7 11ZM37 140v-15m-2 11q-9 0-6-10-2-6 5-8 4-6 10 2m-20 18v-8q1-4 4-4M5 144l85-8"/>
   <path d="M113 65c0-6 13-7 17-3 3-10 20-11 22-1 8-3 11 2 11 4M172 44l8-2 6-6m-25 7 4 1 4-3" />
  </g>
  <g transform="matrix(1 -.085 0 1 0 16)" stroke-linejoin="round">
   <path d="M64 133V74H250V135M68 74 57 59H251V74ZM54 57h198v3H57ZM65 68h184M72 134V75M98 75v58M111 75v58m58-58v58m13-58v58"/>
   <path v-for="i in 32" :key="'r'+i" :d="'M'+(60+i*5.6)+' 61v6'"/>
   <path v-for="i in 8" :key="'l'+i" :d="'M'+(74+i*4.5)+' 77v47H'+(76+i*4.5)+'V77Z'" fill="currentColor" fill-opacity=".25" stroke-width="1"/>
   <path v-for="i in 8" :key="'w'+i" :d="'M'+(177+i*4.5)+' 77v47H'+(179+i*4.5)+'V77Z'" fill="currentColor" fill-opacity=".25"/>
   <path d="M116 75h48v53h-48zM123 78h34v45h-34zM122 114h36m-34 0v14m33-14v14M70 126h46m47 0h46M62 134h174M65 137h138"/>
   <path v-for="i in 5" :key="'p'+i" :d="'M123 '+(78+6*i)+'h34m-34 0Z'" opacity=".82"/>
   <path d="M129 79v34m6-34v34m10-34v34m6-34v34M132 115v13m8-13v13m8-13v13" opacity=".75"/>
   <path d="M120 132h39l14 12H99Zm-6 3h48m-53 3h56m-62 3h66M38 146h197M29 151h143" />
   <path d="M65 141h35m73 0h26M78 130v4m8-4v4m8-4v4M182 130v4m8-4v4" />
  </g>
  <g stroke-width="1.8">
   <path d="M232 140c4-15-6-28-10-43-6-24-7-44 6-68l8-12c1 19 11 31 10 52-1 17-6 29-6 44l2 26" fill="var(--banner)"/>
   <path v-for="n in 5" :key="n" :transform="'translate('+(-2*n+4)+' '+(n*9-9)+')'" d="M232 22q-18 9-18 25l2 3q5-10 20-15l5-5-2-8q-1 4-24 19" fill="var(--banner)"/>
   <path d="M232 140c4-37-27-73-42-69-3 9-1 15 5 23 13 15 21 28 23 46M226 140c-9-37-27-44-34-55m30 55c-8-27-25-34-30-51M233 116q-3-29 11-50m-8 58q-3-22 5-40m-26 14c2-18 18-20 29-30"/>
   <path d="M213 140h35v4h-35zM207 144h48M187 149h69M197 153h38M246 158h14"/>
  </g>
 </g>
</svg></template>
