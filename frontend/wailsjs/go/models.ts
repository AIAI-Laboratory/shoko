export namespace models {
	
	export class Category {
	    id: string;
	    name: string;
	
	    static createFrom(source: any = {}) {
	        return new Category(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	    }
	}
	export class WorkspaceSyncReport {
	    uploaded: number;
	    downloaded: number;
	    merged: number;
	    deleted: number;
	    skipped: number;
	    syncedAt: string;
	    warnings?: string[];

	    static createFrom(source: any = {}) {
	        return new WorkspaceSyncReport(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.uploaded = source["uploaded"];
	        this.downloaded = source["downloaded"];
	        this.merged = source["merged"];
	        this.deleted = source["deleted"];
	        this.skipped = source["skipped"];
	        this.syncedAt = source["syncedAt"];
	        this.warnings = source["warnings"];
	    }
	}
	export class AppConfig {
	    dataDir: string;
	    zoteroApiUrl: string;
	    zoteroDbPath: string;
	    webdavUrl?: string;
	    webdavUsername?: string;
	    webdavPassword?: string;
	    syncWebdavUrl?: string;
	    syncWebdavUsername?: string;
	    syncWebdavPassword?: string;
	    syncIncludePdfs?: boolean;
	    lastSyncAt?: string;
	    categories?: Category[];
	
	    static createFrom(source: any = {}) {
	        return new AppConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dataDir = source["dataDir"];
	        this.zoteroApiUrl = source["zoteroApiUrl"];
	        this.zoteroDbPath = source["zoteroDbPath"];
	        this.webdavUrl = source["webdavUrl"];
	        this.webdavUsername = source["webdavUsername"];
	        this.webdavPassword = source["webdavPassword"];
	        this.syncWebdavUrl = source["syncWebdavUrl"];
	        this.syncWebdavUsername = source["syncWebdavUsername"];
	        this.syncWebdavPassword = source["syncWebdavPassword"];
	        this.syncIncludePdfs = source["syncIncludePdfs"];
	        this.lastSyncAt = source["lastSyncAt"];
	        this.categories = this.convertValues(source["categories"], Category);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class BaselineResult {
	    datasetId: string;
	    metricId: string;
	    value: number;
	    source: string;
	    experimentId: string;
	
	    static createFrom(source: any = {}) {
	        return new BaselineResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.datasetId = source["datasetId"];
	        this.metricId = source["metricId"];
	        this.value = source["value"];
	        this.source = source["source"];
	        this.experimentId = source["experimentId"];
	    }
	}
	export class Baseline {
	    id: string;
	    name: string;
	    paperId: string;
	    citeKey: string;
	    year: string;
	    isOurs: boolean;
	    notes: string;
	    results: BaselineResult[];
	
	    static createFrom(source: any = {}) {
	        return new Baseline(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.paperId = source["paperId"];
	        this.citeKey = source["citeKey"];
	        this.year = source["year"];
	        this.isOurs = source["isOurs"];
	        this.notes = source["notes"];
	        this.results = this.convertValues(source["results"], BaselineResult);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class MatrixCell {
	    hasValue: boolean;
	    value: number;
	    source?: string;
	    experimentId?: string;
	    isBest: boolean;
	    isSecondBest: boolean;
	
	    static createFrom(source: any = {}) {
	        return new MatrixCell(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hasValue = source["hasValue"];
	        this.value = source["value"];
	        this.source = source["source"];
	        this.experimentId = source["experimentId"];
	        this.isBest = source["isBest"];
	        this.isSecondBest = source["isSecondBest"];
	    }
	}
	export class MatrixRow {
	    id: string;
	    name: string;
	    citeKey?: string;
	    year?: string;
	    isOurs: boolean;
	    cells: Record<string, MatrixCell>;
	
	    static createFrom(source: any = {}) {
	        return new MatrixRow(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.citeKey = source["citeKey"];
	        this.year = source["year"];
	        this.isOurs = source["isOurs"];
	        this.cells = this.convertValues(source["cells"], MatrixCell, true);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MetricDef {
	    id: string;
	    name: string;
	    higherIsBetter: boolean;
	    unit: string;
	
	    static createFrom(source: any = {}) {
	        return new MetricDef(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.higherIsBetter = source["higherIsBetter"];
	        this.unit = source["unit"];
	    }
	}
	export class Dataset {
	    id: string;
	    name: string;
	    domain: string;
	    splitInfo: string;
	    url: string;
	    localPath: string;
	    citeKey: string;
	    description: string;
	
	    static createFrom(source: any = {}) {
	        return new Dataset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.domain = source["domain"];
	        this.splitInfo = source["splitInfo"];
	        this.url = source["url"];
	        this.localPath = source["localPath"];
	        this.citeKey = source["citeKey"];
	        this.description = source["description"];
	    }
	}
	export class ComparisonMatrix {
	    datasets: Dataset[];
	    metrics: MetricDef[];
	    rows: MatrixRow[];
	
	    static createFrom(source: any = {}) {
	        return new ComparisonMatrix(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.datasets = this.convertValues(source["datasets"], Dataset);
	        this.metrics = this.convertValues(source["metrics"], MetricDef);
	        this.rows = this.convertValues(source["rows"], MatrixRow);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class DeadlineItem {
	    id: string;
	    date: string;
	    title: string;
	    color: string;
	    note?: string;
	
	    static createFrom(source: any = {}) {
	        return new DeadlineItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.date = source["date"];
	        this.title = source["title"];
	        this.color = source["color"];
	        this.note = source["note"];
	    }
	}
	export class DraftRevision {
	    id: string;
	    label: string;
	    date: string;
	    note: string;
	
	    static createFrom(source: any = {}) {
	        return new DraftRevision(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	        this.date = source["date"];
	        this.note = source["note"];
	    }
	}
	export class DraftTodo {
	    id: string;
	    text: string;
	    done: boolean;
	    createdAt?: string;
	
	    static createFrom(source: any = {}) {
	        return new DraftTodo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.text = source["text"];
	        this.done = source["done"];
	        this.createdAt = source["createdAt"];
	    }
	}
	export class DraftSection {
	    id: string;
	    name: string;
	    status: string;
	    rqIds: string[];
	    assets?: string;
	    notes: string;
	
	    static createFrom(source: any = {}) {
	        return new DraftSection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.status = source["status"];
	        this.rqIds = source["rqIds"];
	        this.assets = source["assets"];
	        this.notes = source["notes"];
	    }
	}
	export class Draft {
	    id: string;
	    title: string;
	    kind: string;
	    overleafUrl: string;
	    pageLimit?: string;
	    status: string;
	    sections: DraftSection[];
	    todos?: DraftTodo[];
	    revisions: DraftRevision[];
	    updatedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Draft(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.kind = source["kind"];
	        this.overleafUrl = source["overleafUrl"];
	        this.pageLimit = source["pageLimit"];
	        this.status = source["status"];
	        this.sections = this.convertValues(source["sections"], DraftSection);
	        this.todos = this.convertValues(source["todos"], DraftTodo);
	        this.revisions = this.convertValues(source["revisions"], DraftRevision);
	        this.updatedAt = source["updatedAt"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class Experiment {
	    id: string;
	    name: string;
	    status: string;
	    rqIds: string[];
	    datasetId: string;
	    methodName: string;
	    isOurs: boolean;
	    starred: boolean;
	    hyperparams: Record<string, string>;
	    metrics: Record<string, number>;
	    takeaway: string;
	    notes: string;
	    createdAt: string;
	    updatedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Experiment(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.status = source["status"];
	        this.rqIds = source["rqIds"];
	        this.datasetId = source["datasetId"];
	        this.methodName = source["methodName"];
	        this.isOurs = source["isOurs"];
	        this.starred = source["starred"];
	        this.hyperparams = source["hyperparams"];
	        this.metrics = source["metrics"];
	        this.takeaway = source["takeaway"];
	        this.notes = source["notes"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	}
	export class HighlightRect {
	    x: number;
	    y: number;
	    w: number;
	    h: number;
	
	    static createFrom(source: any = {}) {
	        return new HighlightRect(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	        this.w = source["w"];
	        this.h = source["h"];
	    }
	}
	export class LatexCompileResult {
	    ok: boolean;
	    pdfFile?: string;
	    log: string;
	    engine: string;
	    durationMs: number;
	
	    static createFrom(source: any = {}) {
	        return new LatexCompileResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.pdfFile = source["pdfFile"];
	        this.log = source["log"];
	        this.engine = source["engine"];
	        this.durationMs = source["durationMs"];
	    }
	}
	export class LatexDoc {
	    id: string;
	    projectSlug?: string;
	    title: string;
	    mainFile: string;
	    template?: string;
	    tags?: string[];
	    createdAt: string;
	    updatedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new LatexDoc(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.projectSlug = source["projectSlug"];
	        this.title = source["title"];
	        this.mainFile = source["mainFile"];
	        this.template = source["template"];
	        this.tags = source["tags"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	}
	export class LatexFileNode {
	    path: string;
	    name: string;
	    isDir: boolean;
	    size: number;
	
	    static createFrom(source: any = {}) {
	        return new LatexFileNode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.isDir = source["isDir"];
	        this.size = source["size"];
	    }
	}
	export class LatexVersion {
	    id: string;
	    label: string;
	    note?: string;
	    auto?: boolean;
	    hash?: string;
	    files: string[];
	    createdAt: string;
	
	    static createFrom(source: any = {}) {
	        return new LatexVersion(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	        this.note = source["note"];
	        this.auto = source["auto"];
	        this.hash = source["hash"];
	        this.files = source["files"];
	        this.createdAt = source["createdAt"];
	    }
	}
	export class LibraryFolder {
	    id: string;
	    name: string;
	    parentId?: string;
	
	    static createFrom(source: any = {}) {
	        return new LibraryFolder(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.parentId = source["parentId"];
	    }
	}
	export class LibraryHighlight {
	    id: string;
	    page: number;
	    text: string;
	    comment?: string;
	    color: string;
	    kind: string;
	    rects?: HighlightRect[];
	    createdAt: string;
	
	    static createFrom(source: any = {}) {
	        return new LibraryHighlight(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.page = source["page"];
	        this.text = source["text"];
	        this.comment = source["comment"];
	        this.color = source["color"];
	        this.kind = source["kind"];
	        this.rects = this.convertValues(source["rects"], HighlightRect);
	        this.createdAt = source["createdAt"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LibraryPaper {
	    id: string;
	    folderId?: string;
	    citeKey: string;
	    itemType: string;
	    title: string;
	    authors: string;
	    year: string;
	    venue?: string;
	    publisher?: string;
	    volume?: string;
	    issue?: string;
	    pages?: string;
	    issn?: string;
	    language?: string;
	    doi?: string;
	    arxivId?: string;
	    url?: string;
	    abstract?: string;
	    summary?: string;
	    limitations?: string;
	    bibtex?: string;
	    pdfFile?: string;
	    zoteroKey?: string;
	    tags?: string[];
	    addedAt: string;
	    updatedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new LibraryPaper(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.folderId = source["folderId"];
	        this.citeKey = source["citeKey"];
	        this.itemType = source["itemType"];
	        this.title = source["title"];
	        this.authors = source["authors"];
	        this.year = source["year"];
	        this.venue = source["venue"];
	        this.publisher = source["publisher"];
	        this.volume = source["volume"];
	        this.issue = source["issue"];
	        this.pages = source["pages"];
	        this.issn = source["issn"];
	        this.language = source["language"];
	        this.doi = source["doi"];
	        this.arxivId = source["arxivId"];
	        this.url = source["url"];
	        this.abstract = source["abstract"];
	        this.summary = source["summary"];
	        this.limitations = source["limitations"];
	        this.bibtex = source["bibtex"];
	        this.pdfFile = source["pdfFile"];
	        this.zoteroKey = source["zoteroKey"];
	        this.tags = source["tags"];
	        this.addedAt = source["addedAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	}
	export class LibraryIndex {
	    folders: LibraryFolder[];
	    papers: LibraryPaper[];
	
	    static createFrom(source: any = {}) {
	        return new LibraryIndex(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.folders = this.convertValues(source["folders"], LibraryFolder);
	        this.papers = this.convertValues(source["papers"], LibraryPaper);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class PaperNote {
	    id: string;
	    kind: string;
	    content: string;
	    comment: string;
	    page: string;
	    rqIds: string[];
	    zoteroKey: string;
	    pdfPageUri: string;
	    createdAt: string;
	
	    static createFrom(source: any = {}) {
	        return new PaperNote(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.kind = source["kind"];
	        this.content = source["content"];
	        this.comment = source["comment"];
	        this.page = source["page"];
	        this.rqIds = source["rqIds"];
	        this.zoteroKey = source["zoteroKey"];
	        this.pdfPageUri = source["pdfPageUri"];
	        this.createdAt = source["createdAt"];
	    }
	}
	export class LiteratureItem {
	    id: string;
	    libraryPaperId?: string;
	    zoteroKey: string;
	    pdfAttachKey: string;
	    pdfUri: string;
	    citeKey: string;
	    title: string;
	    authors: string;
	    year: string;
	    venue: string;
	    doi: string;
	    url: string;
	    zoteroUri: string;
	    role: string;
	    rqIds: string[];
	    summary: string;
	    limitations: string;
	    evidenceQuote: string;
	    notes: PaperNote[];
	    tags: string[];
	    addedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new LiteratureItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.libraryPaperId = source["libraryPaperId"];
	        this.zoteroKey = source["zoteroKey"];
	        this.pdfAttachKey = source["pdfAttachKey"];
	        this.pdfUri = source["pdfUri"];
	        this.citeKey = source["citeKey"];
	        this.title = source["title"];
	        this.authors = source["authors"];
	        this.year = source["year"];
	        this.venue = source["venue"];
	        this.doi = source["doi"];
	        this.url = source["url"];
	        this.zoteroUri = source["zoteroUri"];
	        this.role = source["role"];
	        this.rqIds = source["rqIds"];
	        this.summary = source["summary"];
	        this.limitations = source["limitations"];
	        this.evidenceQuote = source["evidenceQuote"];
	        this.notes = this.convertValues(source["notes"], PaperNote);
	        this.tags = source["tags"];
	        this.addedAt = source["addedAt"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	
	export class QuickNote {
	    id: string;
	    content: string;
	    rqId?: string;
	    color?: string;
	    pinned?: boolean;
	    createdAt: string;
	
	    static createFrom(source: any = {}) {
	        return new QuickNote(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.content = source["content"];
	        this.rqId = source["rqId"];
	        this.color = source["color"];
	        this.pinned = source["pinned"];
	        this.createdAt = source["createdAt"];
	    }
	}
	export class ProjectLinks {
	    overleafUrl: string;
	    zoteroCollection: string;
	    repoUrl: string;
	    dataUrl: string;
	
	    static createFrom(source: any = {}) {
	        return new ProjectLinks(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.overleafUrl = source["overleafUrl"];
	        this.zoteroCollection = source["zoteroCollection"];
	        this.repoUrl = source["repoUrl"];
	        this.dataUrl = source["dataUrl"];
	    }
	}
	export class Project {
	    slug: string;
	    categoryId?: string;
	    title: string;
	    objective: string;
	    venue: string;
	    deadline: string;
	    status: string;
	    links: ProjectLinks;
	    datasets: Dataset[];
	    metrics: MetricDef[];
	    quickNotes?: QuickNote[];
	    deadlines?: DeadlineItem[];
	    createdAt: string;
	    updatedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Project(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.slug = source["slug"];
	        this.categoryId = source["categoryId"];
	        this.title = source["title"];
	        this.objective = source["objective"];
	        this.venue = source["venue"];
	        this.deadline = source["deadline"];
	        this.status = source["status"];
	        this.links = this.convertValues(source["links"], ProjectLinks);
	        this.datasets = this.convertValues(source["datasets"], Dataset);
	        this.metrics = this.convertValues(source["metrics"], MetricDef);
	        this.quickNotes = this.convertValues(source["quickNotes"], QuickNote);
	        this.deadlines = this.convertValues(source["deadlines"], DeadlineItem);
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ResearchQuestion {
	    id: string;
	    title: string;
	    description: string;
	    status: string;
	    conclusion: string;
	
	    static createFrom(source: any = {}) {
	        return new ResearchQuestion(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.status = source["status"];
	        this.conclusion = source["conclusion"];
	    }
	}
	export class ProjectBundle {
	    project: Project;
	    rqs: ResearchQuestion[];
	    literature: LiteratureItem[];
	    baselines: Baseline[];
	    experiments: Experiment[];
	    drafts: Draft[];
	    matrix?: ComparisonMatrix;
	
	    static createFrom(source: any = {}) {
	        return new ProjectBundle(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.project = this.convertValues(source["project"], Project);
	        this.rqs = this.convertValues(source["rqs"], ResearchQuestion);
	        this.literature = this.convertValues(source["literature"], LiteratureItem);
	        this.baselines = this.convertValues(source["baselines"], Baseline);
	        this.experiments = this.convertValues(source["experiments"], Experiment);
	        this.drafts = this.convertValues(source["drafts"], Draft);
	        this.matrix = this.convertValues(source["matrix"], ComparisonMatrix);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class ZoteroCollection {
	    id: number;
	    key: string;
	    name: string;
	    parentId?: number;
	    parentKey?: string;
	    depth: number;
	    fullPath?: string;
	
	    static createFrom(source: any = {}) {
	        return new ZoteroCollection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.key = source["key"];
	        this.name = source["name"];
	        this.parentId = source["parentId"];
	        this.parentKey = source["parentKey"];
	        this.depth = source["depth"];
	        this.fullPath = source["fullPath"];
	    }
	}
	export class ZoteroEntry {
	    itemId: number;
	    key: string;
	    pdfAttachKey?: string;
	    pdfUri?: string;
	    itemType: string;
	    title: string;
	    authors: string;
	    year: string;
	    venue: string;
	    publisher?: string;
	    volume?: string;
	    pages?: string;
	    abstract?: string;
	    doi: string;
	    url: string;
	    citeKey: string;
	    zoteroUri: string;
	    tags: string[];
	    collectionIds: number[];
	    collectionKeys?: string[];
	
	    static createFrom(source: any = {}) {
	        return new ZoteroEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.itemId = source["itemId"];
	        this.key = source["key"];
	        this.pdfAttachKey = source["pdfAttachKey"];
	        this.pdfUri = source["pdfUri"];
	        this.itemType = source["itemType"];
	        this.title = source["title"];
	        this.authors = source["authors"];
	        this.year = source["year"];
	        this.venue = source["venue"];
	        this.publisher = source["publisher"];
	        this.volume = source["volume"];
	        this.pages = source["pages"];
	        this.abstract = source["abstract"];
	        this.doi = source["doi"];
	        this.url = source["url"];
	        this.citeKey = source["citeKey"];
	        this.zoteroUri = source["zoteroUri"];
	        this.tags = source["tags"];
	        this.collectionIds = source["collectionIds"];
	        this.collectionKeys = source["collectionKeys"];
	    }
	}
	export class ZoteroPaperDetails {
	    pdfAttachKey?: string;
	    pdfUri?: string;
	    annotations: PaperNote[];
	
	    static createFrom(source: any = {}) {
	        return new ZoteroPaperDetails(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.pdfAttachKey = source["pdfAttachKey"];
	        this.pdfUri = source["pdfUri"];
	        this.annotations = this.convertValues(source["annotations"], PaperNote);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ZoteroStatus {
	    connected: boolean;
	    mode?: string;
	    apiUrl?: string;
	    dbPath: string;
	    itemCount: number;
	    collectionCount: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new ZoteroStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.connected = source["connected"];
	        this.mode = source["mode"];
	        this.apiUrl = source["apiUrl"];
	        this.dbPath = source["dbPath"];
	        this.itemCount = source["itemCount"];
	        this.collectionCount = source["collectionCount"];
	        this.error = source["error"];
	    }
	}
	export class ZoteroSyncReport {
	    collectionsSynced: number;
	    papersAdded: number;
	    papersUpdated: number;
	    pdfsAttached: number;
	    totalPapers: number;
	
	    static createFrom(source: any = {}) {
	        return new ZoteroSyncReport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.collectionsSynced = source["collectionsSynced"];
	        this.papersAdded = source["papersAdded"];
	        this.papersUpdated = source["papersUpdated"];
	        this.pdfsAttached = source["pdfsAttached"];
	        this.totalPapers = source["totalPapers"];
	    }
	}

}

export namespace updater {

	export class Status {
	    currentVersion: string;
	    availableVersion: string;
	    releaseUrl: string;
	    ready: boolean;
	    supported: boolean;

	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.currentVersion = source["currentVersion"];
	        this.availableVersion = source["availableVersion"];
	        this.releaseUrl = source["releaseUrl"];
	        this.ready = source["ready"];
	        this.supported = source["supported"];
	    }
	}

}

