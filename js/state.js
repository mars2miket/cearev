/**
 * state.js — classic script.
 * The single store. Every UI module reads from here and subscribes
 * to changes.
 */
(function () {
  'use strict';

  var listeners = new Set();

  var initialState = {
    theme: 'light',
    lang: 'en',
    sidebarOpen: window.innerWidth > 700,
    viewMode: 'home'
  };

  var state = Object.assign({}, initialState);

  function getState() {
    return state;
  }

  function setState(patch) {
    var prev = state;
    state = Object.assign({}, state, patch);
    notify(prev);
  }

  function subscribe(fn) {
    listeners.add(fn);
    return function () { listeners.delete(fn); };
  }

  function notify(prev) {
    listeners.forEach(function (fn) {
      try {
        fn(state, prev);
      } catch (err) {
        console.error('[state] subscriber threw:', err);
      }
    });
  }

  function resetState() {
    var prev = state;
    state = Object.assign({}, initialState);
    notify(prev);
  }

  window.getState = getState;
  window.setState = setState;
  window.subscribe = subscribe;
  window.resetState = resetState;
})();
