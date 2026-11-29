#!/usr/bin/env python3
"""Generate seating_brute.c (exhaustive, symmetry-reduced, OpenMP) from seating.json, compile and run it.
Usage: seating_brute.py seating.json out.json"""
import json, sys, subprocess, os, tempfile
d = json.load(open(sys.argv[1])); G = d["guests"]; n = len(G); idx = {g: i for i, g in enumerate(G)}
w = [[0]*n for _ in range(n)]
for a, b, s, *_ in d["pairs"]: w[idx[a]][idx[b]] = w[idx[b]][idx[a]] = s
for a, b in d["must_apart"]: w[idx[a]][idx[b]] = w[idx[b]][idx[a]] = -10000
for a, b in d["must_together"]: w[idx[a]][idx[b]] = w[idx[b]][idx[a]] = 10000
W = ",".join("{" + ",".join(map(str, r)) + "}" for r in w)
src = r'''#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <omp.h>
#define N %d
#define T %d
#define S %d
static const int w[N][N]={%s};
typedef struct{int tab[N],cnt[T],tabw[T][N],u,score;}St;
typedef struct{long long leaves;int best;long long ties;int tab[N];}Res;
static void place(St*s,int g,int t){s->score+=s->tabw[t][g];for(int h=g+1;h<N;h++)s->tabw[t][h]+=w[g][h];s->cnt[t]++;s->tab[g]=t;}
static void unplace(St*s,int g,int t){for(int h=g+1;h<N;h++)s->tabw[t][h]-=w[g][h];s->score-=s->tabw[t][g];s->cnt[t]--;}
static void dfs(St*s,int g,Res*r){
  if(g==N){r->leaves++;if(s->score>r->best){r->best=s->score;r->ties=1;memcpy(r->tab,s->tab,sizeof r->tab);}else if(s->score==r->best)r->ties++;return;}
  int lim=s->u<T?s->u+1:T;
  for(int t=0;t<lim;t++){if(s->cnt[t]>=S)continue;int nu=s->u;if(t==s->u)s->u++;
    if(g==N-1){int sc=s->score+s->tabw[t][g];r->leaves++;if(sc>r->best){r->best=sc;r->ties=1;memcpy(r->tab,s->tab,sizeof r->tab);r->tab[g]=t;}else if(sc==r->best)r->ties++;}
    else{place(s,g,t);dfs(s,g+1,r);unplace(s,g,t);}
    s->u=nu;}
}
#define D 8
static St pre[2000000];static int np=0;
static void gen(St*s,int g){
  if(g==D){pre[np++]=*s;return;}
  int lim=s->u<T?s->u+1:T;
  for(int t=0;t<lim;t++){if(s->cnt[t]>=S)continue;int nu=s->u;if(t==s->u)s->u++;place(s,g,t);gen(s,g+1);unplace(s,g,t);s->u=nu;}
}
int main(){
  St s;memset(&s,0,sizeof s);gen(&s,0);
  Res g={0,-1000000000,0,{0}};double t0=omp_get_wtime();
  #pragma omp parallel
  {Res r={0,-1000000000,0,{0}};
   #pragma omp for schedule(dynamic,1)
   for(int i=0;i<np;i++){St c=pre[i];dfs(&c,D,&r);}
   #pragma omp critical
   {g.leaves+=r.leaves;if(r.best>g.best){g.best=r.best;g.ties=r.ties;memcpy(g.tab,r.tab,sizeof g.tab);}else if(r.best==g.best)g.ties+=r.ties;}}
  double ms=(omp_get_wtime()-t0)*1e3;
  printf("{\"partitions\":%%lld,\"ms\":%%.0f,\"threads\":%%d,\"best\":%%d,\"ties\":%%lld,\"tab\":[",g.leaves,ms,omp_get_max_threads(),g.best,g.ties);
  for(int i=0;i<N;i++)printf("%%s%%d",i?",":"",g.tab[i]);printf("]}\n");}
''' % (n, d["tables"], d["table_size"], W)
tmp = tempfile.mkdtemp(dir=os.environ.get("TMPDIR"))
open(f"{tmp}/b.c", "w").write(src)
subprocess.check_call(["gcc", "-O3", "-march=native", "-fopenmp", "-o", f"{tmp}/b", f"{tmp}/b.c"])
out = json.loads(subprocess.check_output([f"{tmp}/b"]))
out["tables"] = [[G[i] for i in range(n) if out["tab"][i] == t] for t in range(d["tables"])]
json.dump(out, open(sys.argv[2], "w"), indent=1); print(json.dumps({k: v for k, v in out.items() if k != "tab"}))
