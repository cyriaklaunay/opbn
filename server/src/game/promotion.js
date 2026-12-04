// UR promotion requirements decoded from t_star_consumeBean.
// Order is important: same-template materials are allocated before generic ones.
const recipes={
  5:{same:[[5,1]],any:[[6,1]]},
  6:{same:[],any:[[6,2]]},
  7:{same:[],any:[[6,4]]},
  8:{same:[[5,1]],any:[[9,1]]},
  9:{same:[[5,2]],any:[[9,1],[6,2]]},
  10:{same:[[6,1]],any:[[9,2]]}
};
function validateUR(pet,materials){
  const row=recipes[pet.star];
  if(!row)return 'UR promotion unavailable at this star';
  const pool=materials.slice();
  for(const [same,entries] of [[true,row.same],[false,row.any]]){
    for(const [star,count] of entries){
      for(let i=0;i<count;i++){
        const idx=pool.findIndex(m=>m.star===star&&(!same||m.petId===pet.petId));
        if(idx<0)return 'missing '+count+' x '+star+' star '+(same?'same hero':'material');
        pool.splice(idx,1);
      }
    }
  }
  if(pool.length)return 'too many promotion materials';
  return null;
}
module.exports={recipes,validateUR};
