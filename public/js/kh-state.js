// --- State ---
let devicesList = [];
let driversList = [];
let componentsList = [];
let allLogs = [];
let logPage = 0;
const LOG_PAGE_SIZE = 50;
let deviceSearch = '';
let userDeviceSearch = '';
let logFilterComponentId = '';
let logFilterDirection = '';
let logFilterDeviceId = '';
const deviceComponents = {};
const componentLatest = {};

// --- AutoEngine state ---
let auenNodeTypes = [];
let auenAttributeTypes = [];
let auenNodes = [];
let auenTags = [];
let auenLoaded = false;
let cloningFromNodeId = null;
let nodeFilterTagId = '';

// --- Node collapse state ---
const collapsedNodes = new Set(); // nodeId dei nodi collassati (i figli non vengono mostrati)
let collapsedNodesTouched = false; // false finché l'utente non espande/comprime: tutto aperto per default, non è uno stato scelto

// --- Topology collapse state ---
const collapsedTopoNodes = new Set();
const collapsedUserTopoNodes = new Set();

// --- Configuration state ---
let cfgSections = [];
let cfgConfigurations = [];
let cfgLoaded = false;

// --- Feature flags ---
let nodeTypeEditAllowed = false;
