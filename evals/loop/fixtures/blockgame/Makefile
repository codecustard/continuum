CXX ?= c++
CXXFLAGS ?= -std=c++17 -O1 -Wall -Wextra
SRC := $(wildcard src/*.cpp)
plotblock: $(SRC) $(wildcard src/*.hpp)
	$(CXX) $(CXXFLAGS) -Isrc $(SRC) -o $@
clean:
	rm -f plotblock world.dump
