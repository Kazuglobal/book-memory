// Aggregates the per-namespace message files into the single catalog object
// next-intl consumes. The catalog is split so that parallel screen-by-screen
// translation work never edits a shared file — each namespace JSON has exactly
// one owner. Adding a namespace means: create ja/<ns>.json + en/<ns>.json and
// register both here and in en.ts (i18n.test.ts asserts the catalogs stay in
// key-parity).
import book from "./ja/book.json";
import checkout from "./ja/checkout.json";
import common from "./ja/common.json";
import coverPreview from "./ja/coverPreview.json";
import errorPage from "./ja/errorPage.json";
import errors from "./ja/errors.json";
import freeBook from "./ja/freeBook.json";
import funnel from "./ja/funnel.json";
import generation from "./ja/generation.json";
import interview from "./ja/interview.json";
import library from "./ja/library.json";
import meta from "./ja/meta.json";
import nav from "./ja/nav.json";
import notFound from "./ja/notFound.json";
import planSelect from "./ja/planSelect.json";
import recover from "./ja/recover.json";
import share from "./ja/share.json";
import shareDialog from "./ja/shareDialog.json";
import shareEngagement from "./ja/shareEngagement.json";
import shelfCreate from "./ja/shelfCreate.json";
import shelfJoin from "./ja/shelfJoin.json";
import shelfManage from "./ja/shelfManage.json";
import shelfPack from "./ja/shelfPack.json";
import shelfView from "./ja/shelfView.json";
import styleSelect from "./ja/styleSelect.json";

const messages = {
  book,
  checkout,
  common,
  coverPreview,
  errorPage,
  errors,
  freeBook,
  funnel,
  generation,
  interview,
  library,
  meta,
  nav,
  notFound,
  planSelect,
  recover,
  share,
  shareDialog,
  shareEngagement,
  shelfCreate,
  shelfJoin,
  shelfManage,
  shelfPack,
  shelfView,
  styleSelect,
};

export default messages;
