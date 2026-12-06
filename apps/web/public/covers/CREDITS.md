# Plan cover photos

Stock photos for plans without a cover of their own (DECISIONS D-231). The app loads them by URL from the web
origin (`<web>/covers/<name>.webp`); they are not bundled into the app. Each category maps to one of them in
`packages/shared/src/covers.ts`, and hosts can pick any of them on Plot instead of uploading a photo.

Each is used under the [Pexels License](https://www.pexels.com/license/): free for commercial use, no attribution
required, modification allowed; it does not allow selling unaltered copies or implying endorsement by the people
shown. We credit the photographers anyway. Files are WebP, 800 × 600 (4:3, cropped around the busiest part of the
photo, or a fixed edge where noted in the script), quality 72, made by
`apps/mobile/scripts/landing-shots/covers.mjs`. About 1.3 MB for all thirty. D-232 swapped nine for photos taken in
India (chai, café, carrom, cycling, dance, football, music jam, pets, running).

| File                | Shows                                      | Source                                                                                                                     | Photographer        | Licence        |
| ------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ------------------- | -------------- |
| `art.webp`          | Adults painting at easels in a studio      | https://www.pexels.com/photo/teacher-talking-to-students-sitting-behind-the-easels-at-an-art-class-8382228/                | Pavel Danilyuk      | Pexels License |
| `badminton.webp`    | Badminton on an outdoor court at dusk      | https://www.pexels.com/photo/kids-playing-badminton-12969082/                                                              | Atlantic Ambience   | Pexels License |
| `biryani.webp`      | Chicken biryani with curry                 | https://www.pexels.com/photo/delicious-indian-chicken-biryani-with-spicy-curry-28674660/                                   | Kunal Lakhotia      | Pexels License |
| `board-games.webp`  | Carrom in a café in India                  | https://www.pexels.com/photo/young-man-playing-carrom-in-cozy-cafe-setting-33639673/                                       | bhaarat 100nu       | Pexels License |
| `books.webp`        | Friends reading at a picnic                | https://www.pexels.com/photo/friends-reading-a-book-while-in-a-picnic-8764373/                                             | Darina Belonogova   | Pexels License |
| `cafe.webp`         | Friends laughing in an Indian café         | https://www.pexels.com/photo/trendy-young-woman-laughing-at-joke-told-by-man-4307787/                                      | Ketut Subiyanto     | Pexels License |
| `chai.webp`         | Friends toasting chai in clay cups, Agra   | https://www.pexels.com/photo/tea-on-clay-cups-11413997/                                                                    | Amit Sharma         | Pexels License |
| `climbing.webp`     | A climber on a bouldering wall             | https://www.pexels.com/photo/a-woman-climbing-a-bouldering-wall-6701735/                                                   | cottonbro studio    | Pexels License |
| `cooking.webp`      | Friends sharing a dish they made           | https://www.pexels.com/photo/delighted-friends-having-lunch-in-cafe-4349791/                                               | Ketut Subiyanto     | Pexels License |
| `cricket.webp`      | A cricket match on a ground in Maharashtra | https://www.pexels.com/photo/kids-playing-cricket-13509977/                                                                | Sandeep Singh       | Pexels License |
| `cycling.webp`      | A cyclist on a misty Indian country road   | https://www.pexels.com/photo/cyclist-in-foggy-indian-countryside-morning-33430506/                                         | Ritesh Singh        | Pexels License |
| `dance.webp`        | Friends dancing at an Indian wedding party | https://www.pexels.com/photo/women-dancing-together-at-party-16583021/                                                     | Priyanka Jagga      | Pexels License |
| `football.webp`     | A football game on an Indian ground        | https://www.pexels.com/photo/people-playing-soccer-on-grass-field-during-day-3361471/                                      | Yogendra Singh      | Pexels License |
| `gaming.webp`       | Friends with game controllers on a sofa    | https://www.pexels.com/photo/friends-holding-game-controllers-while-sitting-on-the-sofa-7862414/                           | Alena Darmel        | Pexels License |
| `heritage.webp`     | Charminar, Hyderabad                       | https://www.pexels.com/photo/people-walking-near-beige-monument-5615112/                                                   | Gansham Ramchandani | Pexels License |
| `live-music.webp`   | A band under stage lights                  | https://www.pexels.com/photo/lights-over-band-on-stage-on-concert-15583331/                                                | Harimadhav S        | Pexels License |
| `meetup.webp`       | People talking around a laptop             | https://www.pexels.com/photo/a-group-of-people-having-a-discussion-while-looking-at-laptop-5256526/                        | Thirdman            | Pexels License |
| `movies.webp`       | An open-air film screening on grass        | https://www.pexels.com/photo/people-sitting-on-green-grass-field-in-an-outdoor-cinema-6521574/                             | Son Tung Tran       | Pexels License |
| `music-jam.webp`    | A band with guitars by a lake, Bhopal      | https://www.pexels.com/photo/group-of-men-playing-in-a-band-standing-with-their-instruments-near-a-body-of-water-10901755/ | Nishant Kumar       | Pexels License |
| `pets.webp`         | Greeting a street dog, Puducherry          | https://www.pexels.com/photo/a-woman-touching-a-cute-dog-8574738/                                                          | Rishu Bhosale       | Pexels License |
| `photography.webp`  | A photographer on an Indian street         | https://www.pexels.com/photo/young-photographer-taking-pictures-on-the-streets-of-india-16591972/                          | Arnav Pratap Singh  | Pexels License |
| `plants.webp`       | Potting plants together                    | https://www.pexels.com/photo/a-group-of-people-engage-in-gardening-9721352/                                                | cottonbro studio    | Pexels License |
| `pottery.webp`      | Hands shaping clay on a wheel              | https://www.pexels.com/photo/man-using-pottery-wheel-6611271/                                                              | Yan Krukau          | Pexels License |
| `run.webp`          | Two friends running a mountain road, MP    | https://www.pexels.com/photo/back-view-of-a-couple-running-on-a-street-in-mountains-15804623/                              | Tan Danh            | Pexels License |
| `standup.webp`      | A comedian with a microphone               | https://www.pexels.com/photo/man-holding-a-mic-10078868/                                                                   | zaid mohammed       | Pexels License |
| `street-food.webp`  | Pani puri                                  | https://www.pexels.com/photo/delicious-indian-street-food-pani-puri-34270741/                                              | Ar kay              | Pexels License |
| `theatre.webp`      | A stage and red curtain from the seats     | https://www.pexels.com/photo/people-at-theater-713149/                                                                     | Monica Silvestre    | Pexels License |
| `trek.webp`         | Friends on a hilltop at sunset             | https://www.pexels.com/photo/group-of-friends-watching-the-sunset-6125822/                                                 | Rachel Claire       | Pexels License |
| `volunteering.webp` | Volunteers clearing litter in a park       | https://www.pexels.com/photo/volunteers-clean-up-park-environmental-awareness-39038090/                                    | Galib Rahman Nadim  | Pexels License |
| `yoga.webp`         | A yoga group on a lawn in India            | https://www.pexels.com/photo/people-practising-yoga-outside-18364977/                                                      | Balljinder Singh    | Pexels License |
