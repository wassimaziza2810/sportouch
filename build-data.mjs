// Usage: node build-data.mjs  -> writes dummy-data.json (Node 18+)
import { writeFileSync } from "node:fs";

const plans = [["basic",0,15,0.05],["silver",29,100,0.03],["gold",79,null,0.015]]
  .map(([id,monthlyTnd,productLimit,feeRate]) => ({id,monthlyTnd,productLimit,feeRate}));
const sports = ["football","basketball","tennis","running","fitness","swimming","cycling","combat"];
const u = (id,role,name,status="active") => ({id,role,name,email:`${id}@example.com`,phone:"00000000",password:"Demo1234!",status});
const users = [u("admin","admin","Admin Démo"),
  u("buyer1","buyer","Acheteur Un"),u("buyer2","buyer","Acheteuse Deux"),u("buyer3","buyer","Acheteur Trois"),
  u("s1","seller","Vendeur Atlas"),u("s2","seller","Vendeur Vague"),u("s3","seller","Vendeur Ring"),
  u("s4","seller","Particulier Un"),u("s5","seller","Particulier Deux","suspended")];
const s = (userId,type,shopName,plan,approval="approved") => ({userId,type,shopName,plan,approval,
  rne: type==="business" ? `DEMO-RNE-${userId}` : null, logo:`https://placehold.co/200?text=${encodeURIComponent(shopName)}`,
  slogan:"Boutique de démonstration", description:`Boutique fictive ${shopName}.`});
const sellers = [s("s1","business","Atlas Sport","gold"),s("s2","business","Vague Bleue","silver"),
  s("s3","business","Coin du Ring","basic"),s("s4","individual","Seconde Mi-temps","basic"),s("s5","individual","Vélo Malin","basic")];

// title, sport, category, price, stock per variant, variants, seller, discount %
const rows = [
 ["Ballon de football taille 5","football","ballons",45,20,["5"],"s1",0],
 ["Chaussures à crampons","football","chaussures",159,4,["40","42","44"],"s1",15],
 ["Gants de gardien","football","accessoires",55,6,["8","9"],"s1",0],
 ["Maillot d'entraînement","football","vêtements",39,10,["S","M","L"],"s1",10],
 ["Ballon de basketball taille 7","basketball","ballons",65,12,["7"],"s1",0],
 ["Panier mural","basketball","équipement",189,3,["Unique"],"s1",20],
 ["Raquette de tennis","tennis","raquettes",220,5,["Grip 2","Grip 3"],"s1",0],
 ["Balles de tennis (tube de 3)","tennis","ballons",18,40,["Unique"],"s1",0],
 ["Chaussures de running","running","chaussures",179,5,["39","41","43"],"s1",25],
 ["Montre chronomètre","running","accessoires",89,7,["Unique"],"s1",0],
 ["Lunettes de natation","swimming","accessoires",28,25,["Unique"],"s2",0],
 ["Bonnet de bain","swimming","accessoires",12,50,["Unique"],"s2",0],
 ["Maillot de bain sport","swimming","vêtements",59,8,["S","M","L"],"s2",10],
 ["Palmes courtes","swimming","équipement",75,6,["38-40","41-43"],"s2",0],
 ["Tapis de yoga","fitness","équipement",48,15,["Unique"],"s2",0],
 ["Haltères 2 x 5 kg","fitness","équipement",95,9,["Unique"],"s2",15],
 ["Corde à sauter","fitness","accessoires",16,30,["Unique"],"s2",0],
 ["Gants de boxe","combat","accessoires",99,7,["10 oz","12 oz"],"s3",0],
 ["Sac de frappe","combat","équipement",240,1,["Unique"],"s3",10],
 ["Kimono de judo","combat","vêtements",110,4,["150 cm","170 cm"],"s3",0],
 ["Protège-dents","combat","accessoires",14,35,["Unique"],"s3",0],
 ["Raquette d'occasion","tennis","raquettes",80,1,["Grip 3"],"s4",0],
 ["Crampons d'occasion","football","chaussures",50,1,["42"],"s4",0],
 ["Vélo de route d'occasion","cycling","équipement",650,1,["54 cm"],"s5",0],
 ["Casque vélo d'occasion","cycling","accessoires",40,1,["M"],"s5",0],
];
const products = rows.map(([title,sport,category,priceTnd,stock,variants,sellerId,discountPct],i) => {
  const id = `p${i+1}`, used = ["s4","s5"].includes(sellerId);
  return { id, sellerId, title, sport, category, priceTnd, discountPct,
    condition: used ? "used" : "new", approval: id==="p21" ? "pending" : "approved",
    description: `${title}. Produit fictif pour la démonstration.`,
    variants: variants.map((label,v) => ({id:`${id}-v${v+1}`,label,stock})),
    images: [`https://placehold.co/600x600?text=${encodeURIComponent(title)}`] };
});

const fee = sid => plans.find(p => p.id === sellers.find(x => x.userId===sid).plan).feeRate;
const daysAgo = n => new Date(Date.now() - n*864e5).toISOString();
// buyer, product, quantity, status, payment method, payment status, age in days
const orders = [
 ["buyer1","p1",3,"completed","cod","paid",30],["buyer2","p1",2,"completed","online_demo","paid",25],
 ["buyer3","p9",1,"completed","cod","paid",22],["buyer1","p11",4,"completed","cod","paid",20],
 ["buyer2","p18",1,"delivered","online_demo","paid",3],["buyer3","p15",2,"shipped","cod","pending",2],
 ["buyer1","p5",1,"confirmed","cod","pending",1],["buyer2","p7",1,"placed","online_demo","paid",0],
 ["buyer3","p16",1,"cancelled","online_demo","refunded",10],["buyer1","p2",1,"refused","cod","failed",8],
].map(([buyerId,pid,quantity,status,paymentMethod,paymentStatus,age],i) => {
  const p = products.find(x => x.id===pid);
  return { id:`o${i+1}`, buyerId, sellerId:p.sellerId, status, paymentMethod, paymentStatus,
    createdAt: daysAgo(age), deliveredAt: ["completed","delivered"].includes(status) ? daysAgo(Math.max(age-2,1)) : null,
    deliveryFeeTnd: 8, address: {governorate:"Tunis",city:"Ville démo",street:"Rue fictive 1"},
    items: [{variantId:p.variants[0].id, quantity, feeRate:fee(p.sellerId),
      pricePaidTnd: +(p.priceTnd*(1-p.discountPct/100)).toFixed(3)}] };
});
const reviews = [["o1",5,"Très bon ballon."],["o2",4,"Conforme."],["o3",5,"Confortables."],["o4",3,"Correct."]]
  .map(([orderId,rating,comment]) => ({orderId,rating,comment}));

// Real photos from DummyJSON where the product type matches; placeholders otherwise
try {
  const res = await fetch("https://dummyjson.com/products/category/sports-accessories?limit=0",{signal:AbortSignal.timeout(10000)});
  if (!res.ok) throw new Error(res.status);
  const api = (await res.json()).products;
  const match = [["Ballon de football",/^football$/i],["basketball taille",/^basketball$/i],["Panier",/basketball rim/i],
    ["Raquette",/tennis racket/i],["Balles de tennis",/tennis ball/i]];
  let n = 0;
  for (const p of products) {
    const m = match.find(([fr]) => p.title.includes(fr));
    const hit = m && api.find(a => m[1].test(a.title));
    if (hit) { p.images = hit.images; n++; }
  }
  console.log(`Real images added to ${n} products`);
} catch (e) { console.log("API unreachable, placeholders kept:", e.message); }

writeFileSync("dummy-data.json", JSON.stringify({plans,sports,users,sellers,products,orders,reviews},null,2));
console.log(products.length, "products,", orders.length, "orders");
