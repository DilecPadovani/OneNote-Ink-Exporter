import test from 'node:test';
import assert from 'node:assert/strict';
import { isRemoteNotebook } from '../src/model.ts';

test('remote storage is indicated only for notebooks', () => {
  for (const path of ['https://d.docs.live.net/id/Notes', 'onenote:https://team.sharepoint.com/Notes', '\\\\server\\Notes', '//server/Notes']) {
    assert.equal(isRemoteNotebook({ kind: 'notebook', path }), true, path);
    assert.equal(isRemoteNotebook({ kind: 'section', path }), false, path);
  }
  for (const path of ['', 'C:\\Notes', '\\\\?\\C:\\Notes', 'file:///C:/Notes']) {
    assert.equal(isRemoteNotebook({ kind: 'notebook', path }), false, path);
  }
});
