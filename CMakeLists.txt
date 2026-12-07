cmake_minimum_required(VERSION 3.16)
project(skirmish LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
add_library(skirmish_engine
 src/engine/arena.cpp
 src/engine/bots.cpp
 src/engine/layout.cpp
 src/engine/maps.cpp
 src/engine/state_json.cpp)
target_include_directories(skirmish_engine PUBLIC src/engine)
target_compile_options(skirmish_engine PRIVATE -Wall -Wextra -Wpedantic)
if(EMSCRIPTEN)
 add_executable(skirmish src/engine/web.cpp)
 target_link_libraries(skirmish PRIVATE skirmish_engine)
 set_target_properties(skirmish PROPERTIES SUFFIX ".mjs")
 target_link_options(skirmish PRIVATE "-sMODULARIZE=1" "-sEXPORT_ES6=1" "-sENVIRONMENT=web" "-sALLOW_MEMORY_GROWTH=1" "-sEXPORTED_FUNCTIONS=['_game_reset','_game_select_map','_game_configure_match','_game_sandbox','_game_set_tile','_game_adjust_power','_game_set_bot','_game_set_invincible','_game_jump_to','_game_restart','_game_next','_game_out','_game_move','_game_place','_game_tick','_game_state']" "-sEXPORTED_RUNTIME_METHODS=['UTF8ToString']")
else()
 enable_testing()
 add_executable(engine_tests tests/engine.cpp)
 target_link_libraries(engine_tests PRIVATE skirmish_engine)
 add_test(NAME engine COMMAND engine_tests)
 add_executable(lan_engine tools/lan/engine.cpp)
 target_link_libraries(lan_engine PRIVATE skirmish_engine)
endif()

# Offline evolution is opt-in and never linked into the browser game.
option(BLASTIRMISH_BUILD_TRAINER "Build the separate offline bot trainer" OFF)
if(BLASTIRMISH_BUILD_TRAINER AND NOT EMSCRIPTEN)
 find_package(Threads REQUIRED)
 add_executable(bot_trainer tools/bot-training/train.cpp)
 target_link_libraries(bot_trainer PRIVATE skirmish_engine Threads::Threads)
 target_compile_options(bot_trainer PRIVATE -Wall -Wextra -Wpedantic)
endif()

option(BLASTIRMISH_NATIVE_HOST "Build the experimental desktop LAN host" OFF)
if(BLASTIRMISH_NATIVE_HOST AND NOT EMSCRIPTEN)
  add_subdirectory(tools/lan/prototype)
endif()
