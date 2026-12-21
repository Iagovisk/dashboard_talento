import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
    browserPopupRedirectResolver,
    GoogleAuthProvider,
    initializeAuth,
    inMemoryPersistence,
    signInWithPopup,
    signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

const spreadsheetId = '1LOACM_nMnQM83XlbidWIuB7Tj6dUyj0gSwEXwurSiOg';
const sheetName = "'Data de Adquisición de Talento'";

function failure(userMessage) {
    return Object.assign(new Error(userMessage), { userMessage });
}

export async function setupSheetsAccess() {
    const config = await fetch('/__/firebase/init.json');
    if (!config.ok) throw new Error('Firebase configuration unavailable');

    const auth = initializeAuth(initializeApp(await config.json()), {
        persistence: inMemoryPersistence,
        popupRedirectResolver: browserPopupRedirectResolver,
    });
    await auth.authStateReady();
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/spreadsheets.readonly');
    provider.setCustomParameters({ hd: 'farmatodo.com', prompt: 'select_account' });

    return async function readRows() {
        let result;
        try {
            result = await signInWithPopup(auth, provider);
        } catch (error) {
            if (error.code === 'auth/popup-blocked') {
                throw failure('Permite ventanas emergentes para completar el acceso con Google.');
            }
            if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
                throw failure('La conexión con Google se canceló. Puedes volver a intentarlo.');
            }
            throw failure('Google no pudo iniciar sesión. Intenta nuevamente con tu cuenta de Farmatodo.');
        }

        try {
            const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
            if (!token) throw failure('Autoriza la lectura de Google Sheets para cargar las vacantes.');
            return await fetchDashboardRows(token);
        } finally {
            await signOut(auth).catch(() => {});
        }
    };
}

async function fetchDashboardRows(token) {
    const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet`);
    const ranges = ['A:D', 'F:O', 'V:V'];
    for (const range of ranges) url.searchParams.append('ranges', `${sheetName}!${range}`);
    url.searchParams.set('valueRenderOption', 'FORMATTED_VALUE');

    const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) {
        throw failure('Google Sheets no permitió la lectura. Selecciona una cuenta con acceso a la hoja y autoriza la lectura.');
    }
    if (!response.ok) throw new Error('Google Sheets could not be reached');

    const { valueRanges } = await response.json();
    if (!Array.isArray(valueRanges) || valueRanges.length !== ranges.length) {
        throw new Error('Unexpected Sheets response');
    }

    const [requests, vacancyDetails, comments] = valueRanges.map(range => range.values || []);
    return requests.map((request, index) => [
        ...Array.from({ length: 4 }, (_, column) => request[column] ?? ''),
        '',
        ...Array.from({ length: 10 }, (_, column) => vacancyDetails[index]?.[column] ?? ''),
        '', '', '', '', '', '',
        comments[index]?.[0] ?? '',
    ]);
}
