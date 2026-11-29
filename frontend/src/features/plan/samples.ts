// Generated from fixtures/gpx (OpenStreetMap hiking relations, ODbL). Full-resolution tracks, precision 5.
import type { LocalizedText } from '../../lib/i18n';

export interface SampleRoute {
  id: string;
  name: LocalizedText;
  blurb: LocalizedText;
  summitId: string | null;
  polyline: string;
}

export const SAMPLE_ROUTES: SampleRoute[] = [
  {
    id: 'olympus',
    name: { el: 'Όλυμπος: Καταφύγιο Α → Μύτικας', en: 'Olympus: Refuge A → Mytikas' },
    blurb: {
      el: 'Η κλασική ανάβαση στην ψηλότερη κορυφή της Ελλάδας.',
      en: "The classic climb to Greece's highest summit.",
    },
    summitId: 'olympus-mytikas',
    polyline:
      'i}ssF_jwgCAPi@NUNKPW^CNFNP`@\\XNZ?JRLPFLNIHGHTNRHg@bAQr@@tA]DEf@@\\Mf@[PN^Y`@Cb@DTDP?PCFDBLJCRS`@[`AMr@KC[?k@Ns@TWDUVe@VUXq@FWAc@SGBKXEJw@lAB^Dt@AnAA|@Fh@[r@Pd@I`A@ZUXk@n@]x@EbAFjAO\\UjBAlBChAOt@KdAFh@?H@\\@HBXANhBtCt@v@|@dAbBd@hA~AQhAYtBKx@Cz@St@QdBw@`AUp@]TSz@a@vA]x@Oj@[bAXpA_@n@]x@w@p@_An@sClAgA?]Y{@CcCc@OAA`@MXDh@SdACbAUb@U~A@`AQzAWbAS^?~@Mn@HRBt@DzBS|BQ~@ClAWvB[tAOt@iBbFW`AEbAoBxF_@b@CHY~@AlAG^Yj@Mx@k@lBVhANtBh@xANzBL|DHdHErBHpBKdCFf@Xj@XFLBHFDL?BKPUL[Rk@`Ak@~@cA`BEVWxAMrAMlC@pCTjBFV^`Bx@xA^x@r@z@Vd@f@|@R~@FLPb@TTRZPTNBLLFPHNVPTR\\VLL`@JHBHB\\ENAf@OZSd@UNKJG\\Ib@Q\\OVMTGZS^Mf@]ROFELQLIFBBAHMBGJILQJEJMFKPQHCHKDSD]BMJMBQHOHQNe@Jc@@a@DKFKPSFOBSBI@Q@IF?XCB?JJNNd@`@PJJFPBTRHHL@LDPDLDLFDBDJ?NBXDJDPBR@HBBF?BF@PALC@AJBN@J?D@JANBR?XAVA^GRARCZEFCX@LBFKp@DJBDFL?LAD',
  },
  {
    id: 'vikos',
    name: { el: 'Φαράγγι Βίκου: Μονοδένδρι → Βίκος', en: 'Vikos gorge: Monodendri → Vikos' },
    blurb: {
      el: 'Μεγάλη διάσχιση σε ένα από τα βαθύτερα φαράγγια του κόσμου.',
      en: "A long traverse through one of the world's deepest gorges.",
    },
    summitId: null,
    polyline:
      'qnlrFuns}BJg@Hc@Hi@CYGMEYCy@Fa@J]L_@I[SUGSB]?}@Bg@AKCo@?c@F]NLJIHEFCTDNEDI@MESLYBcAJg@JQH?LUPOVQLSCMQMGc@@W?OF[G[Am@B]Ee@Ka@Q[O[G_@YQg@SQOPETEPE_@]YQOCNW]Ia@?EEPQZMTMKYg@O[?UE]?DKCQ{@DPSGG[Se@FY?PY[Mc@AW@MI\\QYm@S??a@UFAb@[@LWIIq@LWAAQSGDQa@Ek@Dm@Fa@JJW]JNWEIYBLWW?YNRUGMHIJIPUVGRIGKBMIGqAn@e@f@[L]Lw@BiAc@eAWy@Nk@jAaAn@QLsAdAaA`@sAC_@KwBAm@KaBhAiGI{DaAkC?iCb@qDD_AFkBKUaA[RgAr@m@Pa@?c@?i@Ny@hBs@`Be@l@c@z@cAnAe@FYD[C]^c@Bi@[eAQmAq@m@OeBa@o@Y}@aA}CkAqHmDiBmEwByDy@EaFeB}G|A}EtDqCnDi@rBMdBW~B{@fCkAjC_CvAcC|D{BrF{BtHiA|AmB`@c@HqC|BaDTi@DoGRgCQoBe@eDKeBbAu@|A[`@u@RkCd@q@hB_@t@k@b@u@d@mArAcErB_C|DmHdGqBxA}ArCsApBuArBaBjD}@zAcAbBiAvBm@bAk@p@k@ZiCnBq@b@i@T[J]Fk@^_@l@Wl@A`@Cp@If@Wv@Wt@o@tAm@hAi@p@Q`@MZCLMTKXAP?\\AJA^Cb@Gf@EN@R?XFVAFAh@Cr@Eb@e@x@_@j@YZYHa@T{@Xu@d@YJK?K@WFIAM?]BKHIHK@GFI@MFMLKFOHE?IDOBSLKTKXILER?NELEFIRIZCRAFIXEh@CZC`@M`@_@f@Yh@Uj@UdAKX]|@Uz@I`@El@Ez@Fl@BZHr@Dp@Hp@B~@Jx@@v@C\\Hb@@`@Bf@Id@EPKNQNKPKFMAQHGLALSFSNSZKNKLGTKPIHODO@CDALOLULOHe@ZMPM^Un@UhAQr@KTMNM^IZGTGNIJITUZOZGNKHE@EVITMHOHSFMJINU^Q^O^OXQPMLIDUJKJ]h@a@d@w@nAcBv@_BGi@B_@G_@GU?MBI@M?c@CMNJb@I\\BXCLGLSLWRO\\KPKPe@t@AJCTGXCRGPAPAL?NFXENENEHED[RW^IXIPIHQb@GLGBQPSXOJOLg@`@KHM?E@K?WJQDI?OFKHSVITKd@Or@IZEVIJILIJGDGHGPMLA@UHWZEDKFIAICILIFGJGHMJI@K@QJK@E?C@BBD@?DE?OEMGAGOKGAEB?FHJDPADECGCEDEHIHONGDS@Q?UGM@GJIPCTATEJI?IIADDJDDEDG?IKSKQIWKQQGCCD@HHRDRL\\LRPNLDTDPHLHDFGBKCE@BDFJLJNFF@?BAFB@BABE@MD@BFBPAFIFKDK?MEMIC@CH?FBJFLHV?HEFADJFAFGBGBBHEHQHYNSTOTGHILKJ',
  },
];
