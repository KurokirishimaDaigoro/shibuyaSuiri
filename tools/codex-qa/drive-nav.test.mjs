import test from 'node:test';
import assert from 'node:assert/strict';
import {Nav} from '../../src/nav.js';

function graph() {
  // A walk and a narrow service road share a junction with the drivable road.
  const nodes = [0,0, 0,30, 200,0, 0,200];
  const edge = (b, drive, w) => ({a:0,b,drive,w,cls:drive?'service':'footway',pts:[0,0,nodes[2*b],nodes[2*b+1]]});
  return {nodes, edges:[edge(1,true,6),edge(2,false,2.6),edge(3,true,4)]};
}

test('車道の全域検索で交差点につながる歩道や幅4mの道に入らない', () => {
  const w = graph(), nav = new Nav(w,true);
  for (const [x,z] of [[200,0],[0,200]]) {
    assert.equal(nav.nearestEdge(x,z).E,w.edges[0]);
  }
  assert.equal(new Nav(w).nearestEdge(200,0).E,w.edges[1]);
});

test('車道がない地図では歩道へ代替せず候補なしを返す', () => {
  const w = graph();
  w.edges.shift();
  assert.equal(new Nav(w,true).nearestEdge(200,0),null);
});

test('近傍の候補が90mより遠い場合の再検索でも車道だけを選ぶ', () => {
  const w = graph();
  w.nodes[3] = -30;
  w.edges[0].pts[3] = -30;
  const nav = new Nav(w,true);
  assert.equal(nav.nearestEdge(79,79).E,w.edges[0]);
});
