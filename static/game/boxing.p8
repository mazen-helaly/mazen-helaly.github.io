pico-8 cartridge // http://www.pico-8.com
version 42
__lua__
-- boxing, draft cart 0.1
-- a placeholder from my game notes, so the
-- page and the cabinet have something to run.
--
-- from the notes:
--  punch at the right time for points
--  dodge punches, three hearts
--  charge an uppercut for extra points
--  gets faster, three rounds
--
-- arrows slip and duck
-- x      jab
-- o      hold, then let go: uppercut

beats_per_round=12

function _init()
 mode="title"
 tick=0
 best=0
 shake=0
 new_game()
end

function new_game()
 score=0
 hearts=3
 round=1
 combo=0
 beats=0
 charge=0
 easy=0
 msg=""
 msg_t=0
 msg_c=7
 me={lean=0,duck=0,t=0,jab=0,hand=1,upper=0}
 bits={}
 set_opp("guard",40)
end

-- how fast things happen
function pace()
 return 1+0.32*(round-1)+min(combo,10)*0.02
end

function set_opp(st,len)
 opp={st=st,t=0,len=len,side=0,hit=0,done=false}
end

function say(s,c)
 msg=s
 msg_c=c
 msg_t=22
end

function next_beat(force)
 beats=beats+1
 if beats>beats_per_round then
  if round==3 then
   finish("win")
  else
   mode="bell"
   tick=0
   sfx(4)
  end
  return
 end
 -- never more than two easy ones in a row
 if force=="open" or (easy<2 and rnd(1)<0.52) then
  easy=easy+1
  set_opp("open",flr(46/pace()))
 else
  easy=0
  set_opp("tell",flr(25/pace()))
  opp.side=-1
  if rnd(1)<0.5 then opp.side=1 end
  sfx(3)
 end
end

function finish(m)
 mode=m
 tick=0
 if score>best then best=score end
 sfx(4)
end

function spark(x,y,c,n)
 for i=1,n do
  local a=rnd(1)
  add(bits,{x=x,y=y,dx=cos(a)*(1+rnd(2)),dy=sin(a)*(1+rnd(2)),c=c,t=8+rnd(8)})
 end
end

-- the moment to land a punch
function mark()
 return flr(opp.len*0.62)
end

function punch(kind)
 if opp.st~="open" or opp.done then
  if combo>0 then combo=0 end
  say("blocked",6)
  sfx(1)
  return
 end
 local d=abs(opp.t-mark())
 local tight=2
 local loose=6
 if kind=="upper" and d<=loose then
  score=score+300+combo*20
  combo=combo+1
  say("uppercut +300",10)
  opp.hit=16
  opp.done=true
  shake=6
  spark(64,46,10,18)
  sfx(2)
 elseif d<=tight then
  score=score+100+combo*10
  combo=combo+1
  say("perfect +100",11)
  opp.hit=10
  opp.done=true
  shake=3
  spark(64,46,7,10)
  sfx(0)
 elseif d<=loose then
  score=score+50+combo*5
  combo=combo+1
  say("good +50",12)
  opp.hit=8
  opp.done=true
  spark(64,46,6,6)
  sfx(0)
 else
  combo=0
  if opp.t<mark() then say("too early",6) else say("too late",6) end
  opp.done=true
  sfx(1)
 end
end

function _update()
 tick=tick+1
 shake=max(0,shake-1)
 msg_t=max(0,msg_t-1)
 for b in all(bits) do
  b.x=b.x+b.dx
  b.y=b.y+b.dy
  b.dy=b.dy+0.15
  b.t=b.t-1
  if b.t<=0 then del(bits,b) end
 end

 if mode=="title" or mode=="over" or mode=="win" then
  if tick>15 and (btnp(5) or btnp(4)) then
   new_game()
   mode="fight"
   sfx(4)
  end
  return
 end

 if mode=="bell" then
  if tick>70 then
   mode="fight"
   round=round+1
   beats=0
   set_opp("guard",24)
  end
  return
 end

 -- moving out of the way
 if me.t>0 then
  me.t=me.t-1
 else
  me.lean=0
  me.duck=0
  if btnp(0) then me.lean=-1 me.t=11 sfx(5) end
  if btnp(1) then me.lean=1 me.t=11 sfx(5) end
  if btnp(3) then me.duck=1 me.t=11 sfx(5) end
 end

 -- hitting back
 me.jab=max(0,me.jab-1)
 me.upper=max(0,me.upper-1)
 if btnp(5) and me.jab==0 and charge==0 then
  me.jab=7
  me.hand=-me.hand
  punch("jab")
 end
 if btn(4) then
  charge=min(charge+1,24)
 elseif charge>0 then
  if charge>=24 then
   me.upper=10
   punch("upper")
  else
   me.jab=7
   punch("jab")
  end
  charge=0
 end

 -- the other corner
 opp.t=opp.t+1
 opp.hit=max(0,opp.hit-1)
 if opp.st=="guard" and opp.t>=opp.len then
  next_beat()
 elseif opp.st=="open" and opp.t>=opp.len then
  set_opp("guard",flr((8+rnd(14))/pace()))
 elseif opp.st=="tell" and opp.t>=opp.len then
  local s=opp.side
  set_opp("swing",9)
  opp.side=s
 elseif opp.st=="swing" then
  if opp.t==3 then
   if me.duck==1 or me.lean==-opp.side then
    score=score+25
    say("slipped +25",14)
    opp.done=true
   else
    hearts=hearts-1
    combo=0
    charge=0
    shake=10
    say("ouch",8)
    spark(64+opp.side*20,92,8,14)
    sfx(6)
    if hearts<=0 then
     finish("over")
     return
    end
   end
  elseif opp.t>=opp.len then
   if opp.done then
    next_beat("open")
   else
    set_opp("guard",flr(26/pace()))
   end
  end
 end
end

-- drawing ------------------------------------

function ring_back()
 cls(1)
 -- crowd
 for i=0,40 do
  local x=(i*37)%128
  local y=6+(i*23)%30
  local b=0
  if (tick+i*5)%40<6 then b=1 end
  circfill(x,y-b,2,0)
 end
 rectfill(0,40,127,41,0)
 -- lights
 for i=0,3 do
  local x=16+i*32
  rectfill(x-5,0,x+5,2,6)
  line(x-4,3,x+4,3,7)
 end
 -- canvas and ropes
 rectfill(0,76,127,127,13)
 for i=0,5 do line(64+(i-2.5)*18,76,64+(i-2.5)*64,127,5) end
 local cols={8,7,12}
 for i=1,3 do
  local y=44+i*9
  line(0,y,127,y,cols[i])
  line(0,y+1,127,y+1,0)
 end
 rectfill(4,44,8,78,8)
 rectfill(119,44,123,78,12)
end

function glove(x,y,r,c,d)
 circfill(x,y+1,r,0)
 circfill(x,y,r,c)
 circfill(x-r*0.3,y-r*0.35,max(1,r*0.35),d)
 rectfill(x-r*0.6,y+r*0.7,x+r*0.6,y+r*1.15,7)
end

function draw_opp()
 local suits={11,9,8}
 local dark={3,4,2}
 local c=suits[round]
 local d=dark[round]
 local bob=sin(tick/40)*1.5
 local x=64
 local y=48+bob
 if opp.hit>0 then
  y=y-3
  x=x+sin(opp.hit/5)*3
 end
 local sx=0
 if opp.st=="tell" then sx=opp.side*2 end
 -- body
 circfill(x+sx,y+42,19,0)
 rectfill(x-17+sx,y+20,x+17+sx,y+46,d)
 rectfill(x-14+sx,y+18,x+14+sx,y+44,c)
 rectfill(x-14+sx,y+38,x+14+sx,y+40,7)
 rectfill(x-4+sx,y+13,x+4+sx,y+19,5)
 -- head
 rectfill(x-12+sx,y-12,x+12+sx,y+13,0)
 rectfill(x-11+sx,y-13,x+11+sx,y+12,6)
 rectfill(x-11+sx,y+8,x+11+sx,y+12,5)
 rectfill(x-9+sx,y-6,x+9+sx,y+3,0)
 line(x+sx,y-13,x+sx,y-18,5)
 circfill(x+sx,y-19,2,c)
 -- eyes
 local e=c
 if opp.st=="tell" and opp.t%4<2 then e=8 end
 if opp.hit>0 then
  print("x",x-7+sx,y-4,7)
  print("x",x+4+sx,y-4,7)
 else
  rectfill(x-6+sx,y-4,x-3+sx,y,e)
  rectfill(x+3+sx,y-4,x+6+sx,y,e)
 end
 -- gloves
 for s=-1,1,2 do
  local gx=x+s*11
  local gy=y+14
  local r=8
  if opp.st=="open" then
   gx=x+s*25
   gy=y+30
  elseif opp.st=="tell" and s==opp.side then
   local k=min(1,opp.t/6)
   gx=x+s*(14+13*k)
   gy=y+14-16*k
   r=8
  elseif opp.st=="swing" and s==opp.side then
   local k=min(1,opp.t/3)
   if opp.t>5 then k=max(0,(9-opp.t)/4) end
   gx=x+s*(27-13*k)
   gy=y-2+52*k
   r=8+9*k
  end
  glove(gx,gy,r,8,14)
 end
 -- the target closes in, hit when the rings meet
 if opp.st=="open" and not opp.done then
  local m=mark()
  local r=7+max(0,(m-opp.t))*0.8
  local col=7
  if abs(opp.t-m)<=2 then col=11 elseif abs(opp.t-m)<=6 then col=10 end
  circ(x,y-1,7,5)
  circ(x,y-1,r,col)
  circ(x,y-1,r+1,col)
 end
 if opp.st=="tell" and opp.t%6<4 then
  local ax=20
  if opp.side==1 then ax=103 end
  print("!",ax+1,60,8)
  print("!",ax,59,10)
 end
end

function draw_me()
 local bob=cos(tick/36)*1.5
 local ox=me.lean*20
 local oy=me.duck*18
 for s=-1,1,2 do
  local x=64+s*30+ox
  local y=112+bob*s+oy
  local r=11
  local c=12
  if me.jab>0 and s==me.hand then
   local k=sin(-me.jab/14)
   x=x-s*26*k
   y=y-46*k
   r=11-3*k
  end
  if s==1 and charge>0 then
   y=y+charge/3
   if charge>=24 and tick%4<2 then c=7 end
  end
  if s==1 and me.upper>0 then
   local k=me.upper/10
   x=70
   y=60+(1-k)*40
   r=10
   c=10
  end
  glove(x,y,r,c,7)
 end
end

function heart(x,y,c)
 circfill(x-2,y,2,c)
 circfill(x+2,y,2,c)
 line(x-4,y+1,x,y+5,c)
 line(x+4,y+1,x,y+5,c)
 line(x-3,y+1,x,y+4,c)
 line(x+3,y+1,x,y+4,c)
 rectfill(x-2,y,x+2,y+2,c)
end

function shade(s,x,y,c)
 print(s,x+1,y+1,0)
 print(s,x,y,c)
end

function mid_print(s,y,c)
 shade(s,64-#s*2,y,c)
end

function hud()
 shade("score "..score,3,6,7)
 for i=1,3 do
  local c=5
  if i<=hearts then c=8 end
  heart(127-i*12,8,c)
 end
 for i=1,3 do
  local c=5
  if i<=round then c=10 end
  rectfill(3+(i-1)*6,14,6+(i-1)*6,15,c)
 end
 if combo>1 then shade(combo.." in a row",3,28,10) end
 if charge>0 then
  rectfill(43,121,85,125,0)
  local c=9
  if charge>=24 then c=10 end
  rectfill(44,122,44+charge*40/24,124,c)
 end
 if msg_t>0 then mid_print(msg,17+msg_t/8,msg_c) end
end

function _draw()
 if shake>0 then camera(rnd(shake)-shake/2,rnd(shake)-shake/2) else camera(0,0) end
 ring_back()
 if mode=="title" then
  camera(0,0)
  rectfill(0,34,127,92,0)
  rectfill(0,36,127,90,8)
  rectfill(0,38,127,88,1)
  mid_print("boxing",46,7)
  mid_print("draft cart 0.1",56,6)
  if tick%30<20 then mid_print("press x to start",74,10) end
  glove(18,63,10,8,14)
  glove(110,63,10,12,7)
  return
 end
 draw_opp()
 draw_me()
 for b in all(bits) do pset(b.x,b.y,b.c) pset(b.x+1,b.y,b.c) end
 camera(0,0)
 hud()
 if mode=="bell" then
  rectfill(0,50,127,76,0)
  mid_print("end of round "..round,56,7)
  mid_print("the next one is faster",66,10)
 elseif mode=="over" or mode=="win" then
  rectfill(0,40,127,92,0)
  if mode=="win" then mid_print("you went the distance",48,11) else mid_print("knocked out",48,8) end
  mid_print("score "..score,60,7)
  mid_print("best "..best,69,6)
  if tick>15 and tick%30<20 then mid_print("press x to go again",81,10) end
 end
end
__sfx__
0002000018660126500c6400863004620000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000
000300000833006320033100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000
000300000c35012350183501f3502466018650126400c630066200000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000
000500001803000000180300000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000
000700002455024540245302452024550245402453024520000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000
00020000126101a6201e6201861000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000
0004000012660106500d6500e6400c6300a6200861000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000
