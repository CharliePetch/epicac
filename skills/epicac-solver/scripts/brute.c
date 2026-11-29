// Brute force: Gray-code walk over all 2^N meals, one dish flipped per step. Scores in tenths (exact ints).
#include <stdio.h>
#include <stdint.h>
#include <time.h>
#define N 32
static const int cost[N]={28,24,6,7,3,3,8,9,5,8,12,14,45,14,16,7,6,5,6,7,5,8,7,6,22,13,16,15,6,8,18,4};
static const int sc[N]={91,72,86,90,84,58,69,82,78,61,79,74,88,64,32,59,66,70,52,55,54,46,51,73,76,83,80,75,68,62,71,59};
int main(){
  const int B=100; int c=0,s=0,best=-1,bc=0; uint64_t bm=0,ties=0,feas=0,g=0;
  struct timespec a,b; clock_gettime(CLOCK_MONOTONIC,&a);
  for(uint64_t i=1;i<=((uint64_t)1<<N);i++){
    if(c<=B){feas++; if(s>best){best=s;bc=c;bm=g;ties=1;} else if(s==best)ties++;}
    if(i==((uint64_t)1<<N))break;
    int k=__builtin_ctzll(i); g^=(uint64_t)1<<k;
    if(g>>k&1){c+=cost[k];s+=sc[k];} else {c-=cost[k];s-=sc[k];}
  }
  clock_gettime(CLOCK_MONOTONIC,&b);
  double ms=(b.tv_sec-a.tv_sec)*1e3+(b.tv_nsec-a.tv_nsec)/1e6;
  printf("{\"n\":%d,\"combos\":%llu,\"feasible\":%llu,\"ms\":%.1f,\"best_score\":%.1f,\"cost\":%d,\"ties\":%llu,\"mask\":%llu}\n",N,(unsigned long long)1<<N,(unsigned long long)feas,ms,best/10.0,bc,(unsigned long long)ties,(unsigned long long)bm);
}
