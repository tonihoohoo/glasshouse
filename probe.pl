#!/usr/bin/perl
# usage: probe.pl list.txt   (lines: name<TAB>url) -> name, codec, kbps, Hz, channels
use strict; use warnings;
my @br1=(0,32,40,48,56,64,80,96,112,128,160,192,224,256,320); my @br2=(0,8,16,24,32,40,48,56,64,80,96,112,128,144,160);
my @sr=(44100,48000,32000); my @asr=(96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000);
sub get { my($u,$s)=@_; open(my $p,'-|','curl','-sL','--max-time',$s,'-A','Mozilla/5.0',$u) or return ''; binmode $p; local $/; my $d=<$p>; close $p; return defined $d?$d:''; }
sub mp3 { my $d=shift; my($n,$hz,$ch)=(0); my $i=0; my $L=length $d; my $sum=0;
 while($i+4<$L){ my($a,$b,$c,$e)=unpack('C4',substr($d,$i,4));
  if($a==255&&($b&0xE0)==0xE0&&(($b>>1)&3)==1){ my $v=($b>>3)&3; my $bi=$c>>4; my $si=($c>>2)&3; if($v!=1&&$bi>0&&$bi<15&&$si<3){
   my $k=$v==3?$br1[$bi]:$br2[$bi]; my $h=$sr[$si]/($v==3?1:$v==2?2:4); my $len=int(($v==3?144:72)*$k*1000/$h)+(($c>>1)&1);
   if($i+$len+1<$L){my($x,$y)=unpack('C2',substr($d,$i+$len,2)); if($x==255&&($y&0xFE)==($b&0xFE)){ $n++;$sum+=$k;$hz=$h;$ch=($e>>6)==3?1:2;$i+=$len;next;}}}}
  $i++; } return $n>20?('MP3',int($sum/$n+.5),$hz,$ch,$n):(); }
sub adts { my $d=shift; my($i,$n,$by,$hz,$ch)=(0,0,0,0,0); my $L=length $d;
 while($i+9<$L){ my @h=unpack('C7',substr($d,$i,7)); if($h[0]==255&&($h[1]&0xF6)==0xF0){ my $s=($h[2]>>2)&15; my $len=(($h[3]&3)<<11)|($h[4]<<3)|($h[5]>>5);
   if($s<12&&$len>7&&$i+$len+1<$L){my($x,$y)=unpack('C2',substr($d,$i+$len,2)); if($x==255&&($y&0xF6)==0xF0){$n++;$by+=$len;$hz=$asr[$s];$ch=(($h[2]&1)<<2)|($h[3]>>6);$i+=$len;next;}}} $i++; }
 return $n>20?('AAC'.($hz<=24000?' (HE)':''),int($by*8*$hz/1024/$n/1000+.5),$hz,$ch,$n):(); }
sub ts { my $d=shift; my %p; my $o=0; for(;$o+188<=length $d;$o+=188){ my $k=substr($d,$o,188); my @h=unpack('C4',$k); next if $h[0]!=0x47; my $pid=(($h[1]&31)<<8)|$h[2]; my $a=($h[3]>>4)&3; next unless $a&1; my $q=4; $q+=1+unpack('C',substr($k,4,1)) if $a&2; next if $q>=188; my $y=substr($k,$q); if(($h[1]&0x40)&&substr($y,0,3) eq "\0\0\1"){ $y=substr($y,9+unpack('C',substr($y,8,1))); } $p{$pid}.=$y; } my($b)=sort{length($p{$b})<=>length($p{$a})}keys %p; return $b?$p{$b}:''; }
sub abs_ { my($b,$u)=@_; return $u if $u=~m{^https?://}; if($u=~m{^/}){ $b=~m{^(https?://[^/]+)}; return $1.$u;} $b=~s/\?.*//; $b=~s{[^/]*$}{}; return $b.$u; }
open my $f,'<',$ARGV[0] or die; my @l=<$f>; close $f; chomp @l; @l=grep{/\t/}@l;
my $run=0; for my $l (@l){ if($run>=8){wait;$run--} my $pid=fork; if($pid){$run++;next}
 my($name,$u)=split /\t/,$l; my @r; my $d='';
 if($u=~/\.m3u8/){ my $b=$u; my $t=get($u,10); if($t=~/STREAM-INF/){ my($v)=grep{!/^#/&&/\S/}split /\r?\n/,$t; $b=abs_($u,$v); $t=get($b,10);} my @s=grep{!/^#/&&/\S/}split /\r?\n/,$t; if(@s){ $d=get(abs_($b,$s[-1]),15); $d=ts($d) if $d=~/^G/; @r=adts($d); @r=mp3($d) unless @r; } }
 else { $d=get($u,8); if($d=~/^fLaC/){ @r=('FLAC',int(length($d)*8/8/1000).'~','','',0); my @x=unpack('C*',substr($d,18,4)); $r[2]=($x[0]<<12)|($x[1]<<4)|($x[2]>>4); $r[3]=(($x[2]>>1)&7)+1; } elsif($d=~/^OggS/){@r=('OGG',int(length($d)*8/8/1000).'~','','',0)} else { my @m=mp3($d); my @a=adts($d); @r=(($m[4]||0)>=($a[4]||0))?@m:@a; } }
 @r=('FAIL','','','') unless @r; print join("\t",$name,@r[0..3],length($d),$u),"\n"; exit; }
while(wait!=-1){}
