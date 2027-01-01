'use strict';
/* iPas 專用 Firebase 專案的 Web 設定，這四項是公開設定，保護資料的是 firestore.rules。
   改成 null 就停用同步，網站回到訪客模式。
   不可放 Service Account、私鑰或任何帳號，說明見 FIREBASE.md。 */
const ipasFirebase = {
  apiKey: 'AIzaSyAtxzWje-v_mOne_3KHA3EBxXnq_fvk8Fk',
  authDomain: 'ipas-practice-e7f50.firebaseapp.com',
  projectId: 'ipas-practice-e7f50',
  appId: '1:528717818867:web:bd86368b5dad57b4280086',
};
