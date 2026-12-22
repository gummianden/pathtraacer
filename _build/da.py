"""The Danish versions of the guides. Used by build.py."""
def guides(fig, cta):
    f = lambda *a, **k: fig(*a, up='../../../', **k)
    S = [
     ('Klassisk softbox', 's0', 'En stor softbox skråt forfra til venstre, et svagt rundt lys til højre og et højt, smalt lys bagfra.', 'Produkter, du ikke har fotograferet før. Formen bliver tydelig uden overraskelser.', 'Højttaler belyst af en stor softbox fra venstre', 'Classic softbox'),
     ('Lyst og hvidt', 's1', 'To store softbokse, en på hver side, og en rund lige ovenfra.', 'Webshops, der vil have et lyst billede næsten uden skygger.', 'Højttaler på lys, hvid baggrund næsten uden skygge', 'High key white'),
     ('Mørkt og eksklusivt', 's2', 'To høje, smalle lys bag produktet og et meget svagt lys forfra, på sort gulv.', 'Elektronik og eksklusiv emballage, hvor omridset bærer billedet.', 'Højttaler på sort baggrund med lys langs kanterne', 'Low key black'),
     ('Skarpe kanter', 's3', 'Smalle lys bagfra i begge sider og et blødt lys forfra, på grå bund.', 'Blanke former. De smalle lys tegner en ren linje langs hver kant.', 'Højttaler med skarpe, lyse linjer langs begge sider', 'Edge highlights'),
     ('Vindueslys', 's4', 'Et varmt spotlys gennem et vinduesmønster og et blødt lys fra den anden side.', 'Produkter til hjemmet, køkkenet og indretning.', 'Højttaler i varmt vindueslys med skygger fra sprosser', 'Window light'),
     ('Solnedgang gennem blade', 's5', 'Et lavt, varmt spotlys gennem et bladmønster.', 'Livsstilsbilleder, kosmetik og alt, der skal føles udendørs.', 'Højttaler i lav, orange sol med skygger fra blade', 'Leafy sunset'),
     ('Farvet lys', 's6', 'Et blågrønt spotlys fra den ene side og et orange fra den anden, på grå bund.', 'Plakater, lanceringer og sociale medier.', 'Højttaler med blågrønt lys fra den ene side og orange fra den anden', 'Colour gels'),
     ('Set lige ovenfra', 's7', 'Et stort, rundt lys lige ovenfra, mens kameraet kigger ned.', 'Små ting samlet på en flade, værktøj, smykker og udpakningsbilleder.', 'Højttaler set lige ovenfra under et stort lys', 'Top-down flat lay')]
    setups = '<div class="two">' + ''.join(f'<div><img src="../../../img/{i}.webp" width="1200" height="900" loading="lazy" alt="{a}" style="display:block;border-radius:16px"><h3>{k+1}. {n}</h3><p><strong>Lamper:</strong> {l}</p><p><strong>Brug den til:</strong> {u}</p><p>Hedder <em>{e}</em> i programmet.</p></div>' for k, (n, i, l, u, a, e) in enumerate(S)) + '</div>'
    return {
    'render-stl-3mf-product-photos': dict(slug='lav-stl-3mf-til-produktbillede', title='Fra STL- eller 3MF-fil til produktbillede, gratis', h1='Fra STL- eller 3MF-fil til produktbillede',
     desc='Lav realistiske billeder af et 3D-print, før du printer det. Åbn en STL eller 3MF i browseren, vælg materiale og lys, og gem billedet. Gratis og uden upload.', alt='Riflet højttaler i orange plast',
     lead='Du kan lave et realistisk billede af et 3D-printet produkt direkte ud fra STL- eller 3MF-filen, uden at printe det først. Pathtråcer åbner begge formater i browseren, lægger plast med synlige printlag på og renderer billedet på dit eget grafikkort. Det er gratis, og filen bliver aldrig uploadet.',
     body=f('m0.webp', 1200, 1200, 'Riflet højttaler i orange plast på beige baggrund', 'Renderet i Pathtråcer. Højttaleren er et opdigtet produkt.', lazy=False) + '''
<h2>Det skal du bruge</h2>
<ul><li>En STL- eller 3MF-fil fra din slicer eller dit CAD-program.</li><li>En aktuel version af Chrome eller Edge.</li><li>Et grafikkort med WebGL 2. Et separat grafikkort er meget hurtigere end et indbygget.</li></ul>
<h2>Trin for trin</h2>
<p>Programmet er på engelsk, så knapper og navne står på engelsk her.</p>
<ol>
<li><strong>Åbn programmet.</strong> Brug det <a href="../../../studio/">online</a>, eller <a href="../../../#download">hent det</a>, og brug det uden internet.</li>
<li><strong>Vælg en lysopsætning.</strong> Classic softbox er et sikkert sted at starte. High key white passer til en webshop.</li>
<li><strong>Træk filen ind i vinduet.</strong> Modellen lander på gulvet i sin rigtige størrelse.</li>
<li><strong>Træk et materiale over på modellen.</strong> Listen har færdige PLA- og PETG-materialer, nogle med synlige printlag. Du kan give hver del sit eget materiale.</li>
<li><strong>Find vinklen.</strong> Tasterne 1 til 6 skifter mellem seks færdige kameravinkler.</li>
<li><strong>Tryk F12 for at rendere.</strong> Vælg størrelse og format, og gem billedet.</li>
</ol>
<h2>STL eller 3MF: hvad skal du eksportere?</h2>
<p>Vælg 3MF, hvis du kan. Formatet gemmer måleenheden, så størrelsen passer, og det kan indeholde flere separate dele. En STL-fil består kun af trekanter, uden måleenhed, farver eller dele.</p>
<div class="tab"><table><thead><tr><th>&nbsp;</th><th>STL</th><th>3MF</th></tr></thead><tbody>
<tr><th>Form</th><td>Trekanter</td><td>Trekanter</td></tr><tr><th>Måleenhed</th><td>Gemmes ikke</td><td>Gemmes</td></tr><tr><th>Separate dele</th><td>Gemmes ikke</td><td>Ja</td></tr><tr><th>Udglatning af flader</th><td>Gemmes ikke</td><td>Gemmes ikke</td></tr></tbody></table></div>
<h2>Hvorfor runde flader kan se kantede ud</h2>
<p>Ingen af formaterne fortæller, hvilke kanter der skal se bløde ud. Pathtråcer regner det ud ved import og retter skyggerne, så en rund flade ser rund ud. Ser du stadig flade felter, var eksporten for grov. Eksportér igen fra CAD med finere opløsning.</p>
<h2>Få det til at ligne et rigtigt print</h2>
<ul><li><strong>Behold printlagene.</strong> De er det, folk genkender som 3D-print. Skalér dem, så de passer til din laghøjde.</li><li><strong>Brug en stor, blød lampe.</strong> Små lamper fremhæver hver eneste linje.</li><li><strong>Sæt et smalt lys bagved.</strong> Det løfter et mørkt print fri af en mørk baggrund.</li><li><strong>Tilføj lidt slid.</strong> Et par fingeraftryk eller fine ridser gør plasten mere troværdig.</li></ul>
<p>Skriv i annoncen, at billedet er en rendering, hvis køberen kan tro, det er et foto af den færdige vare. Tjek markedspladsens regler først: <a href="https://www.etsy.com/legal/sellers/">Etsy</a> vil for eksempel have fotos af selve varen, ikke renderinger.</p>'''),
    'free-keyshot-alternative': dict(slug='gratis-alternativ-til-keyshot', title='Gratis alternativ til KeyShot med åben kildekode', h1='Et gratis alternativ til KeyShot',
     desc='Se, hvordan Pathtråcer, et gratis program til produktbilleder i browseren, klarer sig mod KeyShot og Blender: pris, filformater, rendering og hvornår du skal vælge hvad.', alt='Højttaler med rene lyskanter på grå baggrund',
     lead='Pathtråcer er et gratis program med åben kildekode, der laver produktbilleder i browseren. Det dækker det vigtigste, folk bruger KeyShot til: åbne en model, trække materialer på, sætte lys og rendere et realistisk billede. Det åbner ikke CAD-filer direkte, så KeyShot er stadig bedst til store CAD-modeller.',
     body=f('s3.webp', 1200, 900, 'Højttaler med skarpe lyskanter i begge sider', 'Lysopsætningen Edge highlights, renderet i Pathtråcer.', lazy=False) + '''
<h2>Sådan ser det ud</h2><p>Materialer til venstre, scenen i midten og indstillinger til højre. Billedet bliver path traced, mens du arbejder.</p>''' + f('app-work.webp', 2400, 1500, 'Pathtråcers vindue med højttaler, plante, vase og æble') + '''
<h2>De tre side om side</h2>
<div class="tab"><table><thead><tr><th>&nbsp;</th><th>Pathtråcer</th><th>KeyShot</th><th>Blender</th></tr></thead><tbody>
<tr><th>Pris</th><td>Gratis</td><td>Betalt licens</td><td>Gratis</td></tr>
<tr><th>Kildekode</th><td>Åben, MIT-licens</td><td>Lukket</td><td>Åben, GPL-licens</td></tr>
<tr><th>Hvor det kører</th><td>I Chrome eller Edge, med eller uden internet</td><td>Installeret program</td><td>Installeret program</td></tr>
<tr><th>Lavet til</th><td>Produktbilleder</td><td>Produktbilleder</td><td>Alt inden for 3D, også modellering og animation</td></tr>
<tr><th>Rendering</th><td>Path tracing på grafikkortet</td><td>Ray tracing på processor eller grafikkort</td><td>Path tracing med Cycles på processor eller grafikkort</td></tr>
<tr><th>Åbner</th><td>3MF, STL, GLB, GLTF, OBJ</td><td>Mange formater, også CAD-filer</td><td>Mange 3D-formater</td></tr>
<tr><th>Gemmer</th><td>PNG (også med gennemsigtig baggrund), JPEG, OpenEXR, TIFF, MP4 og separate lag</td><td>Billeder, animationer og lag</td><td>Billeder, animationer og lag</td></tr>
</tbody></table></div>
<h2>Vælg Pathtråcer, hvis</h2>
<ul><li>du kun skal bruge produktbilleder en gang imellem, og en årlig licens er svær at forsvare.</li><li>dine modeller er 3MF-, STL-, GLB- eller OBJ-filer.</li><li>du vil have færdigt studielys i stedet for at bygge det hele op fra bunden.</li><li>du ikke kan installere programmer eller ikke vil uploade dine modeller til en tjeneste.</li></ul>
<h2>Vælg KeyShot, hvis</h2>
<ul><li>du arbejder direkte med CAD-filer som STEP eller SolidWorks, og de skal opdateres løbende.</li><li>du har brug for support, renderfarm eller værktøjer til et helt team.</li></ul>
<h2>Vælg Blender, hvis</h2>
<ul><li>du også vil modellere, forme eller animere.</li><li>du er klar til at bruge tid på at lære et langt større program.</li></ul>
<h2>Det kan Pathtråcer ikke</h2>
<ul><li>Det åbner ikke STEP-, SolidWorks-, Fusion- eller FBX-filer. Eksportér til 3MF, STL eller GLB først.</li><li>Det er ikke et modelleringsprogram. Du kan placere, skalere og give modeller materialer, men ikke designe dem.</li><li>Det bruger ét grafikkort, nemlig det, din browser kører på.</li><li>Det er et ungt projekt. Fandt du en fejl, så skriv den på <a href="https://github.com/gummianden/pathtraacer/issues">GitHub</a>.</li></ul>
<p>Pathtråcer har ingen forbindelse til KeyShot eller Blender. Navnene tilhører deres ejere.</p>
<h2>Det er Pathtråcer god til</h2>
<ul><li>81 materialer at starte med, blandt andet plast, metal, glas, sten, træ, stof og maling.</li><li><a href="../lysopsaetninger-til-produktfoto/">Otte lysopsætninger</a>, der selv tilpasser sig produktets størrelse.</li><li>Lag af tekstur, fingeraftryk og ridser, som du kan skalere hver for sig.</li><li>32-bit lys hele vejen, som kan gemmes i OpenEXR eller TIFF.</li><li>Ti separate lag til efterbehandling, blandt andet farver, retninger, dybde og masker.</li></ul>'''),
    'product-lighting-setups': dict(slug='lysopsaetninger-til-produktfoto', title='8 lysopsætninger til produktfoto, med eksempler', h1='Otte lysopsætninger til produktfoto på det samme produkt',
     desc='Se otte lysopsætninger til produktfoto på det samme produkt: softbox, lyst, mørkt, kantlys, vindueslys, farvet lys og set ovenfra. Med lampernes placering og brug.', alt='Højttaler belyst af en stor softbox',
     lead='Lyset afgør, hvordan et produkt opleves. Blødt lys viser formen, lys bagfra viser kanterne, og et mønster foran lampen giver stemning. Her er den samme højttaler i otte opsætninger, med lamperne og hvad hver af dem er god til. Principperne er de samme med rigtige lamper.',
     body='<h2>Opsætningerne</h2>' + setups + '''
<h2>Sådan vælger du</h2>
<div class="tab"><table><thead><tr><th>Dit produkt</th><th>Start med</th><th>Hvorfor</th></tr></thead><tbody>
<tr><th>Mat plast og 3D-print</th><td>Klassisk softbox</td><td>En stor lampe skjuler små mærker og viser stadig formen</td></tr>
<tr><th>Blankt eller metal</th><td>Skarpe kanter</td><td>Blanke flader spejler lamperne, så høje, smalle lys giver rene linjer</td></tr>
<tr><th>Sorte produkter</th><td>Mørkt og eksklusivt</td><td>Lys bagfra tegner omridset mod en mørk baggrund</td></tr>
<tr><th>Glas</th><td>Skarpe kanter</td><td>Glas ses på kanterne, ikke på overfladen</td></tr>
<tr><th>Billeder til webshop</th><td>Lyst og hvidt</td><td>Lyst og jævnt, næsten uden skygge</td></tr>
<tr><th>Livsstil og sociale medier</th><td>Vindueslys eller Solnedgang gennem blade</td><td>Skyggerne antyder et sted, uden at du skal bygge det</td></tr>
</tbody></table></div>
<h2>Fire regler, der altid gælder</h2>
<ol><li><strong>En større lampe giver en blødere skygge.</strong> Det samme sker, hvis du flytter lampen tættere på, for så ser den større ud fra produktet.</li><li><strong>Lyset bliver hurtigt svagere på afstand.</strong> Dobbelt afstand giver en fjerdedel af lyset.</li><li><strong>En farvet baggrund farver produktet.</strong> Lys kastes tilbage, og det ses tydeligst på metal.</li><li><strong>Start med én lampe.</strong> Få skyggen på plads først, og tilføj så et blødt lys og til sidst et kantlys.</li></ol>'''),
    'path-tracing-in-the-browser': dict(slug='path-tracing-i-browseren', title='Path tracing i browseren: sådan virker det', h1='Sådan virker path tracing i en browser',
     desc='Hvad er path tracing, hvordan adskiller det sig fra ray tracing, hvorfor er billedet kornet i starten, og hvordan kan en hjemmeside gøre det med WebGL og WebGPU?', alt='Opstilling med højttaler, plante, æble, skål og vase i sollys gennem blade',
     lead='Path tracing laver et billede ved at følge lysstråler, mens de rammer ting i en scene og kastes videre, mange gange for hver pixel, og tage gennemsnittet. Bløde skygger, spejlinger, glas og farver, der smitter af, kommer alt sammen af den ene idé. Et moderne grafikkort kan gøre det i en almindelig hjemmeside.',
     body=f('set.jpg', 1280, 800, 'Opstilling med højttaler, plante, æble, træskål og vase', 'Lavet i Pathtråcer med en lampe gennem et bladmønster og et blødt lys.', lazy=False) + '''
<h2>Det sker der for hver pixel</h2>
<ol><li>En stråle forlader kameraet gennem pixlen og rammer en overflade.</li><li>Materialet bestemmer, hvor strålen fortsætter: Et spejl sender den én vej, mat maling sender den i en tilfældig retning, og glas lader den gå igennem.</li><li>Ved hvert sted undersøger programmet også, hvor meget lys der kommer fra lamperne.</li><li>Efter flere refleksioner bliver lyset undervejs til én prøve.</li><li>Pixlen er gennemsnittet af alle sine prøver.</li></ol>
<h2>Path tracing og ray tracing</h2>
<p>Ray tracing er den generelle teknik med at følge stråler. Path tracing er en bestemt måde at bruge den på, hvor hver stråle fortsætter i tilfældige retninger for at fange alt lyset i scenen. Spil bruger ofte kun ray tracing til spejlinger eller skygger og anslår resten.</p>
<h2>Hvorfor billedet er kornet i starten</h2>
<p>Hver prøve er et tilfældigt gæt, så få prøver giver et ujævnt gennemsnit. Kornet falder med kvadratroden af antallet: <strong>Fire gange så mange prøver halverer det</strong>. Derfor tager det sidste korn længst tid.</p>
<div class="two">''' + f('n4.webp', 960, 720, 'Kornet billede af en hvid højttaler efter fire prøver pr. pixel', '4 prøver pr. pixel, direkte fra programmet.') + f('d64.webp', 1440, 1080, 'Glat billede af den samme højttaler', '64 prøver pr. pixel, med kornet fjernet.') + '''</div>
<h2>Hvad en denoiser gør</h2>
<p>En denoiser er et neuralt netværk, der er trænet til at fjerne korn. Det får også overfladernes farver og retninger at vide, så det kan kende forskel på korn og rigtige detaljer. Pathtråcer bruger Open Image Denoise, som kører på WebGPU.</p>
<h2>Sådan kan en hjemmeside gøre det</h2>
<ul><li><strong>WebGL 2</strong> kører beregningen på grafikkortet gennem biblioteket three-gpu-pathtracer, som har åben kildekode.</li><li><strong>En BVH</strong> sorterer trekanterne i kasser, så hver stråle kun skal undersøge nogle få af dem i stedet for millioner.</li><li><strong>WebGPU</strong> kører denoiseren.</li></ul>
<p>Intet bliver sendt til en server. Filerne bliver på din computer, og en hentet kopi virker uden internet.</p>
<h2>Det afgør hastigheden</h2>
<ul><li>Grafikkortet betyder mest. Et separat kort er langt hurtigere end et indbygget.</li><li>Dobbelt bredde og højde giver fire gange så meget arbejde.</li><li>Glas kræver flere refleksioner end plast.</li></ul>''')}
