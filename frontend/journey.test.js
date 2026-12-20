import assert from 'node:assert/strict'
import {progress} from './src/components/journey.js'

const minute=60000
const t={started:new Date(0),minutes:60,delay:0}
assert.equal(progress(t,-minute),0)
assert.equal(progress(t,30*minute),.5)
t.delay=15
t.stopped=new Date(45*minute)
assert.equal(progress(t,37*minute),.5)
assert.equal(progress(t,60*minute),.75)
assert.equal(progress(t,90*minute),1)
