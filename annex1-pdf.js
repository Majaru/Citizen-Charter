/* ============================================================
   annex1-pdf.js — Annex 1 (Unified Application Form for Business Permit) PDF.
   Shared by pre-assessment.html (the blank/filled form) and
   view-application-status.html (the copy for the Regulatory Offices).
   Needs jsPDF and pdf-logos.js.

   buildAnnex1PDF(data) → { doc, filename }
     data holds the form values keyed by the form's field ids / radio names
     (bizName, dtiReg, ownerSurname, spGender, ...), plus:
       lineOfBusiness  [{ lobCode, psic, products, units, grossSales, capital, category }]
       controlNo, dateReceipt   printed in the Tracking Number / Date of Receipt boxes
       signature                data URL of the applicant's signature (optional)
       sameAsMain               true when the business location equals the main address
   Two lines of business or fewer: one page, the Line of Business section is filled in.
   Three or more: the Line of Business section on page 1 says "See page 2", and page 2
   (the Line of Business sheet) lists all of them with the capital of each.
============================================================ */

/* "47111 - Retail selling in groceries" -> "Retail selling in groceries" */
function annexLobName(row) {
  const t = String((row && row.lobCode) || '');
  return t.replace(/^\s*\d+\s*[-\u2013\u2014:]\s*/, '').trim();
}
/* One line per line of business: "1. Retail selling in groceries   |   Capital: PHP 150,000" */
function annexCapitalLines(rows, given) {
  if (!given) return [];
  const out = [];
  rows.forEach(function (r, i) {
    if (!r.capital && !annexLobName(r) && !r.category) return;
    const name = annexLobName(r) || r.category || 'Line of business';
    out.push((i + 1) + '. ' + name + '   |   Capital: ' + (r.capital ? 'PHP ' + r.capital : 'N/A'));
  });
  return out;
}

function buildAnnex1PDF(d) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [215.9, 330.2] });

  const PW = 215.9, ML = 10, MR = 10, MT = 8;
  const CW = PW - ML - MR;
  let y = MT;

  /* helpers */
  const fv  = id => String(d[id] == null ? '' : d[id]).trim();   // text / select values, keyed by form field id
  const rv  = name => String(d[name] == null ? '' : d[name]);   // radio groups, keyed by radio name
  const chk = (val, match) => val === match ? '[X]' : '[ ]';

  const B = () => doc.setFont('helvetica','bold');
  const N = () => doc.setFont('helvetica','normal');
  const S = n => doc.setFontSize(n);
  const T = (str, x, yy, opts) => doc.text(String(str||''), x, yy, opts||{});
  const HL = (yy, x1, x2, lw) => { doc.setLineWidth(lw||0.2); doc.line(x1!=null?x1:ML, yy, x2!=null?x2:(PW-MR), yy); };
  const VL = (xx, y1, y2, lw) => { doc.setLineWidth(lw||0.2); doc.line(xx, y1, xx, y2); };
  const R  = (x,yy,w,h,lw)   => { doc.setLineWidth(lw||0.25); doc.rect(x,yy,w,h); };

  /* ══ LOGOS ══ */
  const sqSize = 16;
  const artaW  = 32;
  const artaH  = 12;
  const gap    = 7;
  const totalW = artaW + gap + sqSize + gap + sqSize + gap + sqSize;
  const startX = (PW - totalW) / 2;
  const rowH   = sqSize;
  const logoPositions = [
    { src: LOGO_ARTA, w: artaW, h: artaH, x: startX,                               y: y + (rowH - artaH) / 2 },
    { src: LOGO_DTI,  w: sqSize, h: sqSize, x: startX + artaW + gap,                y: y },
    { src: LOGO_DILG, w: sqSize, h: sqSize, x: startX + artaW + gap*2 + sqSize,     y: y },
    { src: LOGO_DICT, w: sqSize, h: sqSize, x: startX + artaW + gap*3 + sqSize*2,   y: y },
  ];
  logoPositions.forEach(({ src, w, h, x, y: ly }) => {
    try { doc.addImage(src.split(',')[1], 'PNG', x, ly, w, h); } catch(e) {}
  });
  y += rowH + 3;

  /* ══ TITLE ══ */
  S(7); N(); T('Annex 1', PW/2, y, {align:'center'}); y += 4;
  S(9); B(); T('UNIFIED APPLICATION FORM FOR BUSINESS PERMIT', PW/2, y, {align:'center'}); y += 7;

  /* ══ APP TYPE TABLE ══ */
  const tW = 70, tHdr = 5, tBody = 17, tH = tHdr + tBody;
  // Header row with grey fill
  doc.setFillColor(210,210,210);
  doc.rect(ML, y, tW/2, tHdr, 'F');
  doc.rect(ML+tW/2, y, tW/2, tHdr, 'F');
  R(ML, y, tW, tH, 0.3);
  // Header divider
  HL(y+tHdr, ML, ML+tW, 0.3);
  // Body row dividers
  HL(y+tHdr+tBody/3, ML, ML+tW); HL(y+tHdr+tBody*2/3, ML, ML+tW);
  // Vertical divider
  VL(ML+tW/2, y, y+tH);
  // Header labels
  S(6.5); B();
  T('Type of Transaction', ML+tW/4, y+tHdr-1.2, {align:'center'});
  T('Mode of Payment', ML+tW*3/4, y+tHdr-1.2, {align:'center'});

  const appType = rv('appType'), appFreq = rv('appFreq');
  const typeRows = [['new','New Permit'],['renewal','Renewal of Permit'],['additional','Additional Line of Business']];
  const freqRows = [['annual','Annually'],['biannual','Bi-annually'],['quarterly','Quarterly']];
  S(6.5); N();
  typeRows.forEach(([k,l],i) => T(chk('new',k)+' '+l, ML+1.5, y+tHdr+4.5+i*(tBody/3)));
  freqRows.forEach(([k,l],i) => T(chk(appFreq,k)+' '+l, ML+tW/2+1.5, y+tHdr+4.5+i*(tBody/3)));

  /* tracking fields (right-aligned, labels left-aligned as a group) */
  const lineLen = 46;
  const lineEnd = PW - MR;
  const trackLabels = ['Date of Receipt','Tracking Number','Business ID Number'];
  const maxLblW = Math.max(...trackLabels.map(l => doc.getTextWidth(l + ': ')));
  const blockX = lineEnd - maxLblW - lineLen;
  S(6.5); N();
  trackLabels.forEach((lbl, i) => {
    const rowY = y + 4.5 + i * (tH / 3);
    T(lbl + ': ', blockX, rowY);
    HL(rowY + 1, blockX + maxLblW, lineEnd, 0.2);
    const tv = i === 0 ? d.dateReceipt : i === 1 ? d.controlNo : '';
    if (tv) { B(); T(tv, blockX + maxLblW + 1, rowY); N(); }
  });
  y += tH + 4;

  /* ══ SECTION A HEADER ══ */
  doc.setFillColor(210,210,210); doc.rect(ML,y,CW,5,'F'); doc.setLineWidth(0.25); doc.rect(ML,y,CW,5);
  S(7); B(); T('A.  BUSINESS INFORMATION AND REGISTRATION', ML+2, y+3.5); y+=5;

  /* Business structure */
  const structVal = fv('bizStructure');
  const structs=[['sole','Sole Proprietorship'],['opc','One Person Corporation (OPC)'],
                 ['partnership','Partnership'],['corporation','Corporation'],['cooperative','Cooperative']];
  const spG=rv('spGender'), opcG=rv('opcGender'), corpNat=rv('corpNat');
  const structLineH1 = 6.5 * 0.352 + 1.0;
  const structLineH2 = 6 * 0.352 + 1.0;
  const structPadTop = 2, structPadBot = 2, structRowGap = 1.5;
  const structH = structPadTop + structLineH1 + structRowGap + structLineH2 + structPadBot;
  R(ML,y,CW,structH,0.25);
  const row1Y = y + structPadTop + structLineH1;
  const row2Y = row1Y + structRowGap + structLineH2;
  S(6.5); B(); T('Please choose one', ML+2, row1Y);
  S(6.5); N();
  const structPositions = {};
  let sx = ML+34;
  structs.forEach(([v,l]) => {
    structPositions[v] = sx;
    T(chk(structVal,v)+' '+l, sx, row1Y);
    sx += doc.getTextWidth(chk(structVal,v)+' '+l)+5;
  });
  S(6); N();
  T(chk(spG,'male')+' Male  '+chk(spG,'female')+' Female', structPositions['sole'], row2Y);
  T(chk(opcG,'male')+' Male  '+chk(opcG,'female')+' Female', structPositions['opc'], row2Y);
  y += structH;

  /* DTI / TIN */
  R(ML,y,CW/2,6,0.25); R(ML+CW/2,y,CW/2,6,0.25);
  S(6); B(); T('DTI/SEC/CDA Registration Number:', ML+2, y+2.5); N(); T(fv('dtiReg'), ML+2, y+5.5);
  B(); T('Tax Identification Number (TIN):', ML+CW/2+2, y+2.5); N(); T(fv('tin'), ML+CW/2+2, y+5.5); y+=6;

  /* Business Name */
  R(ML,y,CW,6,0.25); S(6); B(); T('Business Name:', ML+2, y+2.5); N(); T(fv('bizName'), ML+26, y+5.5); y+=6;

  /* Trade Name */
  R(ML,y,CW,6,0.25); B(); T('Trade Name/Franchise (If applicable):', ML+2, y+2.5); N(); T(fv('tradeName'), ML+58, y+5.5); y+=6;

  /* ── Main Office Address ── */
  const addrH = 18;
  R(ML, y, CW, addrH, 0.35);
  S(6);

  const r1y = y+4.5;
  const r2y = y+10, r3y = y+16;
  B(); T('Main Office Address:', ML+2, y+2);

  // Row 1 — underline starts exactly 1 space after label
  // Row 1
  B(); T('House/Bldg. No.', ML+2,   r1y); N(); T(fv('houseNo'),    ML+19,  r1y); HL(r1y+0.8, ML+19,  ML+56,  0.15);
  B(); T('Name of Building', ML+58,  r1y); N(); T(fv('bldgName'),   ML+76,  r1y); HL(r1y+0.8, ML+76,  ML+128, 0.15);
  B(); T('Lot No.',          ML+130, r1y); N(); T(fv('lotNo'),       ML+138, r1y); HL(r1y+0.8, ML+138, ML+158, 0.15);
  B(); T('Block No.',        ML+160, r1y); N(); T(fv('blockNo'),     ML+170, r1y); HL(r1y+0.8, ML+170, ML+CW-1, 0.15);


  // Row 2
  B(); T('Street',       ML+2,   r2y); N(); T(fv('street'),     ML+9,   r2y); HL(r2y+0.8, ML+9,   ML+60,  0.15);
  B(); T('Barangay',    ML+62,  r2y); N(); T(fv('barangay'),   ML+72,  r2y); HL(r2y+0.8, ML+72,  ML+126, 0.15);
  B(); T('Subdivision', ML+128, r2y); N(); T(fv('subdivision'),ML+141, r2y); HL(r2y+0.8, ML+141, ML+CW-1, 0.15);

  // Row 3
  B(); T('City/Municipality', ML+2,   r3y); N(); T(fv('cityMun'),  ML+19,  r3y); HL(r3y+0.8, ML+19,  ML+74,  0.15);
  B(); T('Province',          ML+76,  r3y); N(); T(fv('province'),  ML+86,  r3y); HL(r3y+0.8, ML+86,  ML+130, 0.15);
  B(); T('Zip Code',          ML+132, r3y); N(); T(fv('zipCode'),   ML+142, r3y); HL(r3y+0.8, ML+142, ML+CW-1, 0.15);
  y += addrH;

  /* Tel / Mobile / Email */
  R(ML,y,CW,7,0.25); S(6.5);
  B(); T('Telephone No.:', ML+2,  y+4.5); N(); T(fv('telNo'),    ML+19,  y+4.5); HL(y+5, ML+19,  ML+72,  0.15);
  B(); T('Mobile No.',     ML+74, y+4.5); N(); T(fv('mobileNo'), ML+86,  y+4.5); HL(y+5, ML+86,  ML+128, 0.15);
  B(); T('Email Address:', ML+130,y+4.5); N(); T(fv('email'),    ML+147, y+4.5); HL(y+5, ML+147, ML+CW,  0.15); y+=7;

  /* Name rows */
  // 5-column name row: col1=label | col2=Surname | col3=Given Name | col4=Middle Name | col5=Suffix
  const labelColW = 52;
  const dataW     = CW - labelColW;
  const colW      = [dataW*0.27, dataW*0.33, dataW*0.27, dataW*0.13]; // Surname, Given, Middle, Suffix
  function nameRow(line1, line2, vals) {
    // Split label lines to fit within labelColW, then size row to content
    S(6); B();
    const line1Parts = doc.splitTextToSize(line1, labelColW - 4);
    const line2Parts = doc.splitTextToSize(line2, labelColW - 4);
    const allLabelLines = [...line1Parts, ...line2Parts];
    const lineH = 3.6; // mm per line at size 6
    const labelContentH = allLabelLines.length * lineH + 2;
    const minH = 14;
    const h = Math.max(minH, labelContentH + 6); // +6 for header row + value row

    R(ML, y, CW, h, 0.25);
    VL(ML+labelColW, y, y+h, 0.25);

    // Draw label lines vertically centered
    const labelStartY = y + (h - allLabelLines.length * lineH) / 2 + lineH;
    S(6); B();
    line1Parts.forEach((ln, i) => T(ln, ML+2, labelStartY + i * lineH));
    line2Parts.forEach((ln, i) => T(ln, ML+2, labelStartY + line1Parts.length * lineH + i * lineH));

    // Header row for data cols — positioned in top portion
    let nx = ML+labelColW;
    const headers = ['Surname','Given Name','Middle Name','Suffix'];
    S(6.5); B();
    colW.forEach((w,i) => {
      T(headers[i], nx+2, y+5.5);
      nx += w;
      if (i < 3) VL(nx, y, y+h, 0.25);
    });
    // Values — positioned near bottom
    nx = ML+labelColW;
    N(); S(7);
    vals.forEach((v,i) => { T(v, nx+2, y+h-3); nx += colW[i]; });
    y += h;
  }
  const ownerVals = structVal==='sole' ? [fv('ownerSurname'),fv('ownerGiven'),fv('ownerMiddle'),fv('ownerSuffix')]
                  : ['','','',''];
  const offVals = ['corporation','partnership','cooperative'].includes(structVal)
                  ? [fv('offSurname'),fv('offGiven'),fv('offMiddle'),fv('offSuffix')]
                  : structVal==='opc'
                  ? [fv('opcSurname'),fv('opcGiven'),fv('opcMiddle'),fv('opcSuffix')]
                  : ['','','',''];
  nameRow('(For Sole Proprietorship)', 'Name of Owner', ownerVals);
  nameRow('(For Corporations/Cooperatives/Partnerships)', 'Name of President/Officer in Charge', offVals);

  /* Corp nationality */
  R(ML,y,CW,5,0.25); S(6); B(); T('For Corporation:', ML+2, y+3.5);
  N(); T(chk(corpNat,'filipino')+' Filipino    '+chk(corpNat,'foreign')+' Foreign', ML+28, y+3.5); y+=5;

  /* ══ SECTION B HEADER ══ */
  doc.setFillColor(210,210,210); doc.rect(ML,y,CW,5,'F'); doc.setLineWidth(0.25); doc.rect(ML,y,CW,5);
  S(7); B(); T('B.  BUSINESS OPERATION', ML+2, y+3.5); y+=5;

  /* ── B. Business Operation — 4 columns ── */
  const c1x=ML, c1w=56, c2x=ML+56, c2w=48, c3x=ML+104, c3w=28, c4x=ML+132, c4w=CW-132;
  const opH=12;
  R(ML,y,CW,opH,0.25);
  VL(c2x,y,y+opH,0.25); VL(c4x,y,y+opH,0.25);
  S(6);
  B(); T('Business Area (in sq.m.):', c1x+2, y+3.5); N(); T(fv('bizArea'),  c1x+28, y+3.5); HL(y+4,  c1x+28, c1x+c1w-2, 0.15);
  B(); T('Total No. of Employees', c2x+2, y+3); B(); T('in Establishment', c2x+2, y+5.8);
  B(); T('No. of Employees', c3x+2, y+3); B(); T('Residing within', c3x+2, y+5.8);
  B(); T('No. of Delivery Vehicles', c4x+2, y+3); B(); T('(If applicable)', c4x+2, y+5.8);
  B(); T('Total Floor Area (in sq.m.):', c1x+2, y+9.5); N(); T(fv('floorArea'), c1x+29, y+9.5); HL(y+10, c1x+29, c1x+c1w-2, 0.15);
  B(); T('Male',   c2x+2,  y+9.5); N(); T(fv('empMale'),   c2x+7,  y+9.5); HL(y+10, c2x+7,  c2x+21,    0.15);
  B(); T('Female', c2x+23, y+9.5); N(); T(fv('empFemale'), c2x+31, y+9.5); HL(y+10, c2x+31, c2x+c2w-2, 0.15);
  N(); T(fv('empResiding'), c3x+2, y+9.5); HL(y+10, c3x+2, c3x+20, 0.15);
  B(); T('Van/Truck',  c4x+2,  y+9.5); N(); T(fv('dvVan'),  c4x+13, y+9.5); HL(y+10, c4x+13, c4x+31, 0.15);
  B(); T('Motorcycle', c4x+33, y+9.5); N(); T(fv('dvMoto'), c4x+45, y+9.5); HL(y+10, c4x+45, c4x+63, 0.15);
  y+=opH;

  /* Same as main */
  const sameMain=!!d.sameAsMain;
  R(ML,y,CW,5,0.25); S(6); N();
  T(chk(sameMain?'yes':'no','yes')+' Same as Main Office Address', ML+2, y+3.5); y+=5;

  /* Business location address */
  const bl={
    h:sameMain?fv('houseNo'):fv('blHouseNo'), bn:sameMain?fv('bldgName'):fv('blBldgName'),
    l:sameMain?fv('lotNo'):fv('blLotNo'), bk:sameMain?fv('blockNo'):fv('blBlockNo'),
    s:sameMain?fv('street'):fv('blStreet'), br:sameMain?fv('barangay'):fv('blBarangay'),
    sub:sameMain?fv('subdivision'):fv('blSubdivision'), c:sameMain?fv('cityMun'):fv('blCity'),
    p:sameMain?fv('province'):fv('blProvince'), z:sameMain?fv('zipCode'):fv('blZip')
  };
  const blH=18;
  R(ML,y,CW,blH,0.35); S(6);
  B(); T('Business Location Address:', ML+2, y+2);
  const bl1y=y+4.5;
  B(); T('House/Bldg. No.', ML+2,   bl1y); N(); T(bl.h,  ML+19,  bl1y); HL(bl1y+0.8, ML+19,  ML+56,  0.15);
  B(); T('Name of Building', ML+58,  bl1y); N(); T(bl.bn, ML+76,  bl1y); HL(bl1y+0.8, ML+76,  ML+128, 0.15);
  B(); T('Lot No.',          ML+130, bl1y); N(); T(bl.l,  ML+138, bl1y); HL(bl1y+0.8, ML+138, ML+158, 0.15);
  B(); T('Block No.',        ML+160, bl1y); N(); T(bl.bk, ML+170, bl1y); HL(bl1y+0.8, ML+170, ML+CW-1, 0.15);
  const bl2y=y+10;
  B(); T('Street',      ML+2,   bl2y); N(); T(bl.s,   ML+9,   bl2y); HL(bl2y+0.8, ML+9,   ML+60,  0.15);
  B(); T('Barangay',   ML+62,  bl2y); N(); T(bl.br,  ML+72,  bl2y); HL(bl2y+0.8, ML+72,  ML+126, 0.15);
  B(); T('Subdivision',ML+128, bl2y); N(); T(bl.sub, ML+141, bl2y); HL(bl2y+0.8, ML+141, ML+CW-1, 0.15);
  const bl3y=y+15.5;
  B(); T('City/Municipality', ML+2,   bl3y); N(); T(bl.c, ML+19,  bl3y); HL(bl3y+0.8, ML+19,  ML+74,  0.15);
  B(); T('Province',          ML+76,  bl3y); N(); T(bl.p, ML+86,  bl3y); HL(bl3y+0.8, ML+86,  ML+130, 0.15);
  B(); T('Zip Code',          ML+132, bl3y); N(); T(bl.z, ML+142, bl3y); HL(bl3y+0.8, ML+142, ML+CW-1, 0.15);
  y+=blH;

  /* Owned + Tax Declaration + Property ID */
  const ownedVal=fv('ownership');
  R(ML,y,CW,6,0.25); S(6);
  B(); T('Owned?', ML+2, y+4); N();
  T(chk(ownedVal,'yes')+' Yes    '+chk(ownedVal,'no')+' No', ML+18, y+4);
  B(); T('If Yes, Tax Declaration No', ML+54, y+4); N(); T(ownedVal==='yes'?fv('taxDecNo'):'', ML+81, y+4); HL(y+4.5, ML+81, ML+122, 0.15);
  B(); T('or Property Identification No.', ML+124, y+4); N(); T(ownedVal==='yes'?fv('propIdNo'):'', ML+154, y+4); HL(y+4.5, ML+154, ML+CW-1, 0.15);
  y+=6;

  /* Tax incentives */
  const tiVal=rv('taxIncentive');
  R(ML,y,CW,6,0.25); S(6);
  B(); T('Do you have tax incentives from any Government Entity?', ML+2, y+4); N();
  T(chk(tiVal,'yes')+' Yes (Please attach a copy of your certificate)    '+chk(tiVal,'no')+' No', ML+84, y+4); y+=6;

  /* Business activity */
  const actVal=rv('bizActivity');
  R(ML,y,CW,6,0.25); S(6); B(); T('Business Activity (Please check one):', ML+2, y+4); N();
  const acts=[['main','Main Office'],['branch','Branch Office'],['admin','Admin Office Only'],['warehouse','Warehouse']];
  let ax=ML+58;
  acts.forEach(([v,l])=>{ T(chk(actVal,v)+' '+l, ax, y+4); ax+=doc.getTextWidth(chk(actVal,v)+' '+l)+4; });
  T(chk(actVal,'others')+' Others, Please Specify:', ax, y+4);
  if(actVal==='others') T(fv('bizActivityOther'), ax+26, y+4);
  HL(y+4.5, ax+26, ML+CW-1, 0.15);
  y+=6;

  /* Line of Business table: filled in when there are two lines of business or fewer.
     With three or more, this section says "See page 2" and the next page is a
     "Line of Business" sheet that lists all of them. */
  const lobGiven = Array.isArray(d.lineOfBusiness);
  const lobAll = lobGiven ? d.lineOfBusiness : [];
  const lobMore = lobAll.length > 2;
  const lobShown = lobAll.slice(0, 2);
  const lCols=[
    {l:'Line of Business\n(Code)',w:24},
    {l:'Philippine Standard\nIndustrial Code\n(If Available)',w:28},
    {l:'Products / Services',w:62},
    {l:'No. of\nUnits',w:18},
    {l:"Last Year's Gross\nSales/Receipts",w:CW-132}
  ];
  const lHdrH=12, lMinRow=6;
  S(6);
  const lCells = [0,1].map(ri => {
    const row = lobShown[ri] || {};
    return [annexLobName(row), row.psic || '', row.products || '', row.units || '', row.grossSales || ''];
  });
  const lRowHs = lCells.map(cells => Math.max(lMinRow, Math.min(4, Math.max(...cells.map((t,ci) => doc.splitTextToSize(String(t), lCols[ci].w-2).length))) * 2.9 + 2));
  const lBodyH = lobMore ? lMinRow * 2 : lRowHs[0] + lRowHs[1];   // three or more: just "See page 2"
  const lTotalH = lHdrH + lBodyH;
  R(ML,y,CW,lTotalH,0.25);
  let lx=ML; S(5.5); B();
  lCols.forEach((c,i)=>{
    c.l.split('\n').forEach((ln,li)=>T(ln,lx+1,y+3+li*3));
    lx+=c.w; if(i<lCols.length-1) VL(lx,y,y+(lobMore ? lHdrH : lTotalH),0.25);
  });
  HL(y+lHdrH,ML,ML+CW,0.25);
  if (lobMore) {
    // three or more lines of business: they are all listed on the next page
    S(7); B(); T('See page 2', ML+CW/2, y+lHdrH+lBodyH/2+1.2, {align:'center'});
  } else {
    HL(y+lHdrH+lRowHs[0],ML,ML+CW,0.15);
    N(); S(6);
    let ry = y + lHdrH;
    lCells.forEach((cells, ri) => {
      let cx = ML;
      cells.forEach((v, ci) => {
        const ls = doc.splitTextToSize(String(v), lCols[ci].w-2).slice(0,4);
        doc.text(ls, cx+1, ry+3.2);
        cx += lCols[ci].w; if (ci < lCols.length-1) VL(cx, ry, ry+lRowHs[ri], 0.15);
      });
      ry += lRowHs[ri];
    });
  }
  y+=lTotalH;

  /* Business description (and the capital of each line of business) */
  const descParts = [];
  if (fv('bizDesc')) descParts.push(fv('bizDesc'));
  if (!lobMore) annexCapitalLines(lobShown, lobGiven).forEach(l => descParts.push(l));   // with 3+, the capitals are on page 2
  S(6);
  const descLines = [];
  descParts.forEach(t => doc.splitTextToSize(t, CW-4).forEach(l => descLines.push(l)));
  // The table above grew from one row to two; take that space back from the description
  // box so the declaration and signature block still fit on the page.
  const descMin = Math.max(16, 42 - (lTotalH - (lHdrH + lMinRow)));
  const descH=Math.max(descMin, descLines.length*3.5+6);
  R(ML,y,CW,descH,0.25); S(6); B(); T('Line of Business: Business Description', ML+2, y+4);
  N(); doc.text(descLines, ML+2, y+8); y+=descH;

  /* ══ SECTION C HEADER ══ */
  doc.setFillColor(210,210,210); doc.rect(ML,y,CW,5,'F'); doc.setLineWidth(0.25); doc.rect(ML,y,CW,5);
  S(7); B(); T('C.  DECLARATION', ML+2, y+3.5); y+=5;

  /* ══ DECLARATION + SIGNATURE (one combined box, no border between them) ══ */
  const declPart1 = 'I DECLARE UNDER PENALTY OF PERJURY that all information in this application are true and correct based on my personal knowledge and authentic records submitted to the ';
  const declUnderline = 'City Government of Davao';
  const declPart2 = '. Any false or misleading information supplied, or production of fake/falsified documents shall be grounds for appropriate legal action against me and automatically revokes the permit. I hereby agree that all personal data (as defined under the Data Privacy Act of 2012 and its Implementing Rules and Regulations) and account transaction information or records with the City/Municipal Government may be processed, profiled or shared to requesting parties or for the purpose of any court, legal process, examination, inquiry and audit or investigation of any authority.';
  const decl = declPart1 + declUnderline + declPart2;
  const sigH = 28;
  S(5.5); N();
  const declLines=doc.splitTextToSize(decl, CW-4);
  // Use getTextDimensions to get the ACTUAL rendered height
  const declTextH = doc.getTextDimensions(declLines).h;
  const declH = declTextH + 6; // 3mm top + 3mm bottom padding
  R(ML, y, CW, declH + sigH, 0.25);
  doc.text(declLines, ML+2, y+3.5);

  // Underline 'City Government of Davao' on the first line
  // Measure position: part1 ends, then underline text begins
  S(5.5); N();
  const _p1w  = doc.getStringUnitWidth(declPart1) * 5.5 / doc.internal.scaleFactor;
  const _ulw  = doc.getStringUnitWidth(declUnderline) * 5.5 / doc.internal.scaleFactor;
  const _lhMm = 5.5 * (25.4 / 72) * 1.15; // line height in mm
  // Find which line the underline text is on and its x offset
  const _p1Lines = doc.splitTextToSize(declPart1, CW-4);
  const _lastP1Line = _p1Lines[_p1Lines.length - 1];
  const _lastP1W = doc.getStringUnitWidth(_lastP1Line) * 5.5 / doc.internal.scaleFactor;
  const _lineIdx = _p1Lines.length - 1; // 0-based line index
  const _ulX = ML + 2 + _lastP1W;
  const _ulY = y + 3.5 + _lineIdx * _lhMm + 0.3; // slightly below baseline
  HL(_ulY, _ulX, _ulX + _ulw, 0.2);

  y+=declH;

  /* ══ SIGNATURE BLOCK ══ */

  const sigUrl = d.signature || null;   // data URL of the applicant's signature, if any

  const sigLineW = CW * 0.5;
  const sigLineX = ML + (CW - sigLineW) / 2;
  const sigCX = ML + CW / 2;

  // Signature image centered above the line — preserve aspect ratio
  if(sigUrl){
    try {
      const imgProps = doc.getImageProperties(sigUrl.split(',')[1]);
      const maxW = sigLineW;
      const maxH = 6;
      const ratio = Math.min(maxW / imgProps.width, maxH / imgProps.height);
      const iW = imgProps.width * ratio;
      const iH = imgProps.height * ratio;
      const iX = sigCX - iW / 2; // centered horizontally
      // Position so bottom of signature sits just above the printed name (y+5)
      doc.addImage(sigUrl.split(",")[1], "PNG", iX, y+5-iH, iW, iH);
    } catch(e){}
  }

  // Seal image — bottom right corner beside signature block
  const SEAL_IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOYAAACsCAYAAABvqdCxAABCGmNhQlgAAEIaanVtYgAAAB5qdW1kYzJwYQARABCAAACqADibcQNjMnBhAAAAQfRqdW1iAAAAR2p1bWRjMm1hABEAEIAAAKoAOJtxA3VybjpjMnBhOjFkZWVhY2NjLTA4NjktNGEzMS1hZDNiLWE0OWVjNmM4YjlhOQAAAAHianVtYgAAAClqdW1kYzJhcwARABCAAACqADibcQNjMnBhLmFzc2VydGlvbnMAAAAA7mp1bWIAAABBanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5hY3Rpb25zLnYyAAAAABhjMnNo3zQv7LqNRM2DWbGtQOKIxAAAAKVjYm9yoWdhY3Rpb25zgaNmYWN0aW9ubGMycGEuY3JlYXRlZG1zb2Z0d2FyZUFnZW50aENhbnZhIEFJcWRpZ2l0YWxTb3VyY2VUeXBleFNodHRwOi8vY3YuaXB0Yy5vcmcvbmV3c2NvZGVzL2RpZ2l0YWxzb3VyY2V0eXBlL2NvbXBvc2l0ZVdpdGhUcmFpbmVkQWxnb3JpdGhtaWNNZWRpYQAAAMNqdW1iAAAAQGp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuaGFzaC5kYXRhAAAAABhjMnNoVu/wiB++c2Uu8JJJ8UWqIgAAAHtjYm9ypWpleGNsdXNpb25zgaJlc3RhcnQYIWZsZW5ndGgZQiZkbmFtZW5qdW1iZiBtYW5pZmVzdGNhbGdmc2hhMjU2ZGhhc2hYIKdId9tF2MTBGprz9ZGXwu/yarNkjuo0dy1Anc3vNLjlY3BhZEgAAAAAAAAAAAAAAgtqdW1iAAAAJ2p1bWRjMmNsABEAEIAAAKoAOJtxA2MycGEuY2xhaW0udjIAAAAB3GNib3Knamluc3RhbmNlSUR4LHhtcDppaWQ6NzVkYjQ2OWQtOWE4ZS00Y2Y3LTkzNWItYWNlOTdhODA1NWQ2dGNsYWltX2dlbmVyYXRvcl9pbmZvo2RuYW1lZ2MycGEtcnNndmVyc2lvbmUwLjAuMHdvcmcuY29udGVudGF1dGguYzJwYV9yc2UwLjAuMGlzaWduYXR1cmV4TXNlbGYjanVtYmY9L2MycGEvdXJuOmMycGE6MWRlZWFjY2MtMDg2OS00YTMxLWFkM2ItYTQ5ZWM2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AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPZZAgCCn43OnAH8FHeYRpbpoH4PY89tZmI6UoMNtrjEV3DE6kNrpPAurGHhT8OctA6pJ9N73JTbtB949/55h8XY/wiWQJwyV2MtdOBwo8qRG99LAIchCn4wCsTs7BAWMsdKx8CymjtZk3IWkhhCqclM0kadJIsrvz0f9oLDBm6EmE1Qkb2kb83CtNKae2kVwkNriEb2zun0wwTBtMzZgBy0cDH95jRa3kL+kXpo/NpjlZ2yh1f+kIroQOXDUVQeqtydjW6EI2Y9cBCuLUMSjZP7jU/1ZC+o8oV74vbzMZZ2iUf0pENsD+vvB9TWhInxYGteMQ76YbLfw1rOSE3PeRHbcoW9Ne7jpLh/1LeCp/WDjmaMN+FQ4bkdq6PVDjjZs2OCXt8JH31lT5Czx/ya3miYCgk5cvzkRVNnzd/t0p4Z8q6lL4YMfmYBb1sW6qH7eRARC9kyT0Bywv1dB2VmoY4XszLCqColhhZDqPBblRO9eCrNKG31B1JzgGuQPNJ5Tp8BhIUE4N0frQp7r5/gLqMT7rAmKO8oZoYXLfPauHi7/ecKkD9pYBC6jAr2+KeNE+7uuDFY4X8AemDKofUTOxur6kFi7zD2vQOsAFA73CvYlsk+W0aZLAgMilpmBWCsGRRcsadtXCYPilmp0wryvlkwSnBiy8bEhGB3mosw5Dlqm0W1Ng12giAAAAC0ZVhJZklJKgAIAAAABgASAQMAAQAAAAEAAAAaAQUAAQAAAFYAAAAbAQUAAQAAAF4AAAAoAQMAAQAAAAIAAAATAgMAAQAAAAEAAABphwQAAQAAAGYAAAAAAAAAYAAAAAEAAABgAAAAAQAAAAYAAJAHAAQAAAAwMjEwAZEHAAQAAAABAgMAAKAHAAQAAAAwMTAwAaADAAEAAAD//wAAAqAEAAEAAADmAAAAA6AEAAEAAACsAAAAAAAAAN2/fXIAAAAJcEhZcwAADsQAAA7EAZUrDhsAAATlaVRYdFhNTDpjb20uYWRvYmUueG1wAAAAAAA8P3hwYWNrZXQgYmVnaW49J++7vycgaWQ9J1c1TTBNcENlaGlIenJlU3pOVGN6a2M5ZCc/Pgo8eDp4bXBtZXRhIHhtbG5zOng9J2Fkb2JlOm5zOm1ldGEvJz4KPHJkZjpSREYgeG1sbnM6cmRmPSdodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjJz4KCiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0nJwogIHhtbG5zOkF0dHJpYj0naHR0cDovL25zLmF0dHJpYnV0aW9uLmNvbS9hZHMvMS4wLyc+CiAgPEF0dHJpYjpBZHM+CiAgIDxyZGY6U2VxPgogICAgPHJkZjpsaSByZGY6cGFyc2VUeXBlPSdSZXNvdXJjZSc+CiAgICAgPEF0dHJpYjpDcmVhdGVkPjIwMjYtMDYtMjQ8L0F0dHJpYjpDcmVhdGVkPgogICAgIDxBdHRyaWI6RGF0YT57JnF1b3Q7ZG9jJnF1b3Q7OiZxdW90O0RBSE5jSmlIamw0JnF1b3Q7LCZxdW90O3VzZXImcXVvdDs6JnF1b3Q7VUFIS29fOTcxTncmcXVvdDssJnF1b3Q7YnJhbmQmcXVvdDs6JnF1b3Q7QkFIS28xZGRlSUEmcXVvdDt9PC9BdHRyaWI6RGF0YT4KICAgICA8QXR0cmliOkV4dElkPmE4ZGM0NTk2LWZlMDgtNGVlZC05NDIxLTU3YzA5M2Q5MTg3MDwvQXR0cmliOkV4dElkPgogICAgIDxBdHRyaWI6RmJJZD41MjUyNjU5MTQxNzk1ODA8L0F0dHJpYjpGYklkPgogICAgIDxBdHRyaWI6VG91Y2hUeXBlPjI8L0F0dHJpYjpUb3VjaFR5cGU+CiAgICA8L3JkZjpsaT4KICAgPC9yZGY6U2VxPgogIDwvQXR0cmliOkFkcz4KIDwvcmRmOkRlc2NyaXB0aW9uPgoKIDxyZGY6RGVzY3JpcHRpb24gcmRmOmFib3V0PScnCiAgeG1sbnM6Q29udGFpbnNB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';
  const sealW = 29, sealH = 22;
  const sealX = ML + CW - sealW - 4;
  const sealY = y + 1;
  doc.addImage(SEAL_IMG, 'PNG', sealX, sealY, sealW, sealH);

  // Printed name — centered, just above the line
  S(7); N(); T(fv('printedName'), sigCX, y+5, {align:'center'});

  // Signature line
  HL(y+8, sigLineX, sigLineX+sigLineW, 0.5);

  // SIGNATURE label — below the line
  S(5.5); B();
  T('SIGNATURE OF APPLICANT/OWNER OVER PRINTED NAME', sigCX, y+12, {align:'center'});

  // Designation value — centered, above its line
  const desLineW = CW * 0.35;
  const desLineX = ML + (CW - desLineW) / 2;
  S(6); N(); T(fv('designation'), sigCX, y+17, {align:'center'});

  // Designation line
  HL(y+20, desLineX, desLineX+desLineW, 0.5);

  // DESIGNATION label — below the line
  S(5.5); B();
  T('DESIGNATION / POSITION / TITLE', sigCX, y+24, {align:'center'});

  y += sigH;

  /* ══ LINE OF BUSINESS SHEET (only when more than two lines of business) ══ */
  if (lobMore) annexDrawLobSheet(doc, d, lobAll);

  /* ══ OUTPUT ══ */
  const namePart = [fv('ownerSurname'), fv('ownerGiven')].filter(Boolean).join(', ') || 'APPLICANT';
  return { doc: doc, filename: 'APPLICATION FORM_' + namePart + '.pdf' };
}

/* The Line of Business sheet: header, title and the "B. Line of Business" table for
   ALL lines of business, then a Business Description box with the capital of each. */
function annexDrawLobSheet(doc, d, lob) {
  const PW = 215.9, PH = 330.2, ML = 10, MR = 10, CW = PW - ML - MR, BOTTOM = PH - 14;
  const B = function () { doc.setFont('helvetica', 'bold'); };
  const N = function () { doc.setFont('helvetica', 'normal'); };
  const S = function (n) { doc.setFontSize(n); };
  const T = function (str, x, yy, o) { doc.text(String(str == null ? '' : str), x, yy, o || {}); };
  const VL = function (xx, y1, y2, lw) { doc.setLineWidth(lw || 0.2); doc.line(xx, y1, xx, y2); };
  const R = function (x, yy, w, h, lw) { doc.setLineWidth(lw || 0.25); doc.rect(x, yy, w, h); };
  const rowsOf = function (str, w) { return doc.splitTextToSize(String(str || ''), w); };

  doc.addPage();
  let y = 8;
  doc.setTextColor(0, 0, 0);

  /* header: logos (same row as the Annex 1) */
  const sq = 16, artaW = 32, artaH = 12, gap = 7;
  const totalW = artaW + gap + sq + gap + sq + gap + sq, startX = (PW - totalW) / 2;
  [{ s: LOGO_ARTA, w: artaW, h: artaH, x: startX, yy: y + (sq - artaH) / 2 },
   { s: LOGO_DTI,  w: sq, h: sq, x: startX + artaW + gap, yy: y },
   { s: LOGO_DILG, w: sq, h: sq, x: startX + artaW + gap * 2 + sq, yy: y },
   { s: LOGO_DICT, w: sq, h: sq, x: startX + artaW + gap * 3 + sq * 2, yy: y }
  ].forEach(function (l) { try { doc.addImage(l.s.split(',')[1], 'PNG', l.x, l.yy, l.w, l.h); } catch (e) {} });
  y += sq + 3;

  /* title */
  S(7); N(); T('Annex 1', PW / 2, y, { align: 'center' }); y += 4;
  S(9); B(); T('UNIFIED APPLICATION FORM FOR BUSINESS PERMIT', PW / 2, y, { align: 'center' }); y += 7;

  /* B. LINE OF BUSINESS */
  const bar = function () {
    doc.setFillColor(210, 210, 210); doc.rect(ML, y, CW, 5, 'F'); doc.setLineWidth(0.25); doc.rect(ML, y, CW, 5);
    S(7); B(); T('B.  LINE OF BUSINESS', ML + 2, y + 3.5); y += 5;
  };
  const lCols = [
    { l: 'Line of Business\n(Code)', w: 24 },
    { l: 'Philippine Standard\nIndustrial Code\n(If Available)', w: 28 },
    { l: 'Products / Services', w: 62 },
    { l: 'No. of\nUnits', w: 18 },
    { l: "Last Year's Gross\nSales/Receipts", w: CW - 132 }
  ];
  const hdrH = 12;
  const drawHead = function () {
    doc.setFillColor(210, 210, 210); doc.rect(ML, y, CW, hdrH, 'F'); R(ML, y, CW, hdrH, 0.25);
    let x = ML; S(5.5); B();
    lCols.forEach(function (c, i) {
      c.l.split('\n').forEach(function (ln, li) { T(ln, x + 1, y + 3 + li * 3); });
      x += c.w; if (i < lCols.length - 1) VL(x, y, y + hdrH, 0.25);
    });
    y += hdrH; N();
  };
  const newPage = function () {
    doc.addPage(); y = 10;
    S(7); N(); T('Annex 1 - Unified Application Form for Business Permit: B. Line of Business (continued)', ML, y); y += 5;
  };
  const firstSheetPage = doc.internal.getNumberOfPages();

  bar(); drawHead();
  lob.forEach(function (row) {
    const cells = [annexLobName(row) || 'Pending - to be assigned by Business Bureau', row.psic || 'N/A', row.products || '-', row.units || '-', row.grossSales || '-'];
    S(6.5);
    const wrapped = cells.map(function (t, i) { return rowsOf(t, lCols[i].w - 2); });
    const h = Math.max(7, Math.max.apply(null, wrapped.map(function (w) { return w.length; })) * 3.1 + 3);
    if (y + h > BOTTOM) { newPage(); drawHead(); }
    R(ML, y, CW, h, 0.25);
    let x = ML; N(); S(6.5);
    wrapped.forEach(function (w, i) { doc.text(w, x + 1, y + 4); x += lCols[i].w; if (i < lCols.length - 1) VL(x, y, y + h, 0.15); });
    y += h;
  });

  /* Line of Business: Business Description = the capital of every line of business */
  const dWrapped = [];
  S(6.5); N();
  (annexCapitalLines(lob, true).length ? annexCapitalLines(lob, true) : ['-']).forEach(function (t) { rowsOf(t, CW - 4).forEach(function (l) { dWrapped.push(l); }); });
  const dH = Math.max(18, dWrapped.length * 3.4 + 8);
  if (y + dH > BOTTOM) newPage();
  R(ML, y, CW, dH, 0.25);
  S(6); B(); T('Line of Business: Business Description', ML + 2, y + 4);
  N(); S(6.5); doc.text(dWrapped, ML + 2, y + 8.5);
  y += dH;

  /* page numbers when the sheet itself runs onto more than one page */
  const pages = doc.internal.getNumberOfPages();
  if (pages - firstSheetPage > 0) {
    for (let i = firstSheetPage; i <= pages; i++) { doc.setPage(i); S(6); N(); doc.setTextColor(110, 110, 110); T('Page ' + (i - firstSheetPage + 1) + ' of ' + (pages - firstSheetPage + 1), PW / 2, PH - 6, { align: 'center' }); }
  }
}